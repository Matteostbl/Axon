/**
 * Native Windows Sony PlayStation Controller HID Monitor (DualSense, DualSense Edge, DualShock 4)
 * via koffi (N-API) + hid.dll + setupapi.dll + kernel32.dll.
 * - Detects the PlayStation (PS) Guide button globally (in-app AND background/tray!)
 * - Opens HID handle with FILE_SHARE_READ | FILE_SHARE_WRITE + FILE_FLAG_OVERLAPPED
 *   so it NEVER blocks Electron and NEVER conflicts with games or Steam Input.
 * - ZERO PowerShell, ZERO extra npm dependencies, ZERO native C++ compilation.
 */
const koffi = require('koffi');

const SONY_VID = 0x054c;
const DUALSENSE_PIDS = new Set([0x0ce6, 0x0df2]);
const DUALSHOCK4_PIDS = new Set([0x05c4, 0x09cc, 0x0ba0]);

const DIGCF_PRESENT = 0x00000002;
const DIGCF_DEVICEINTERFACE = 0x00000010;
const GENERIC_READ = 0x80000000;
const FILE_SHARE_READ = 0x00000001;
const FILE_SHARE_WRITE = 0x00000002;
const OPEN_EXISTING = 3;
const FILE_FLAG_OVERLAPPED = 0x40000000;
const ERROR_IO_PENDING = 997;
const INVALID_HANDLE_VALUE = -1n;

const HID_GUID = koffi.struct('AXON_HID_GUID', {
  Data1: 'uint32',
  Data2: 'uint16',
  Data3: 'uint16',
  Data4: koffi.array('uint8', 8),
});

const SP_DEVICE_INTERFACE_DATA = koffi.struct('AXON_SP_DEV_IFACE_DATA', {
  cbSize: 'uint32',
  InterfaceClassGuid: HID_GUID,
  Flags: 'uint32',
  Reserved: 'uintptr_t',
});

const HIDD_ATTRIBUTES = koffi.struct('AXON_HIDD_ATTRIBUTES', {
  Size: 'uint32',
  VendorID: 'uint16',
  ProductID: 'uint16',
  VersionNumber: 'uint16',
});

const OVERLAPPED_STRUCT = koffi.struct('AXON_OVERLAPPED', {
  Internal: 'uintptr_t',
  InternalHigh: 'uintptr_t',
  Offset: 'uint32',
  OffsetHigh: 'uint32',
  hEvent: 'uintptr_t',
});

function isInvalidHandle(h) {
  if (h === null || h === undefined || h === 0 || h === 0n) return true;
  if (typeof h === 'bigint') {
    return h === INVALID_HANDLE_VALUE || h === 0xffffffffffffffffn || h === 0xffffffffn;
  }
  return h === -1 || h === 0xffffffff;
}

/**
 * Extracts PS Guide button state from a Sony DualSense / DualShock 4 HID input report.
 * Supports both USB and Bluetooth report formats!
 */
function parseSonyPsButton(pid, buf, len) {
  if (!buf || len < 8) return false;
  const reportId = buf[0];

  if (DUALSENSE_PIDS.has(pid)) {
    // DualSense USB: Report ID 0x01, 64 bytes -> byte 10 bit 0x01 = PS button
    if (reportId === 0x01 && len >= 12) {
      return Boolean(buf[10] & 0x01);
    }
    // DualSense Bluetooth full report: Report ID 0x31, 78 bytes -> byte 11 bit 0x01 = PS button
    if (reportId === 0x31 && len >= 13) {
      return Boolean(buf[11] & 0x01);
    }
    // DualSense Bluetooth basic report: Report ID 0x01, 10 bytes -> byte 7 bit 0x01
    if (reportId === 0x01 && len >= 8 && len < 12) {
      return Boolean(buf[7] & 0x01);
    }
    return false;
  }

  if (DUALSHOCK4_PIDS.has(pid)) {
    // DualShock 4 USB: Report ID 0x01, 64 bytes -> byte 7 bit 0x01 = PS button
    if (reportId === 0x01 && len >= 8) {
      return Boolean(buf[7] & 0x01);
    }
    // DualShock 4 Bluetooth: Report ID 0x11, 78 bytes -> byte 9 bit 0x01 = PS button
    if (reportId === 0x11 && len >= 10) {
      return Boolean(buf[9] & 0x01);
    }
    return false;
  }

  return false;
}

class NativeSonyHidMonitor {
  constructor({ onGuide, onStatus }) {
    this.onGuide = onGuide || (() => {});
    this.onStatus = onStatus || (() => {});

    this.mode = 'ACTIVE';
    this.running = false;
    this.timer = null;

    this.handle = null;
    this.eventHandle = null;
    this.pid = 0;
    this.readBuf = Buffer.alloc(128);
    this.overlapped = { Internal: 0, InternalHigh: 0, Offset: 0, OffsetHigh: 0, hEvent: 0 };
    this.pendingRead = false;
    this.prevPsPressed = false;
    this.lastScanAt = 0;
    this.connected = false;

    this.initDlls();
  }

  initDlls() {
    if (process.platform !== 'win32') return;
    try {
      const hid = koffi.load('hid.dll');
      const setupapi = koffi.load('setupapi.dll');
      const kernel32 = koffi.load('kernel32.dll');

      this.HidD_GetHidGuid = hid.func('HidD_GetHidGuid', 'void', [koffi.out(koffi.pointer(HID_GUID))]);
      this.HidD_GetAttributes = hid.func('HidD_GetAttributes', 'bool', [
        'uintptr_t',
        koffi.inout(koffi.pointer(HIDD_ATTRIBUTES)),
      ]);

      this.SetupDiGetClassDevsW = setupapi.func('SetupDiGetClassDevsW', 'uintptr_t', [
        koffi.pointer(HID_GUID),
        'str16',
        'void *',
        'uint32',
      ]);
      this.SetupDiEnumDeviceInterfaces = setupapi.func('SetupDiEnumDeviceInterfaces', 'bool', [
        'uintptr_t',
        'void *',
        koffi.pointer(HID_GUID),
        'uint32',
        koffi.inout(koffi.pointer(SP_DEVICE_INTERFACE_DATA)),
      ]);
      this.SetupDiGetDeviceInterfaceDetailW = setupapi.func(
        'SetupDiGetDeviceInterfaceDetailW',
        'bool',
        [
          'uintptr_t',
          koffi.pointer(SP_DEVICE_INTERFACE_DATA),
          'uint8 *',
          'uint32',
          koffi.out(koffi.pointer('uint32')),
          'void *',
        ]
      );
      this.SetupDiDestroyDeviceInfoList = setupapi.func('SetupDiDestroyDeviceInfoList', 'bool', [
        'uintptr_t',
      ]);

      this.CreateFileW = kernel32.func('CreateFileW', 'uintptr_t', [
        'str16',
        'uint32',
        'uint32',
        'void *',
        'uint32',
        'uint32',
        'void *',
      ]);
      this.ReadFile = kernel32.func('ReadFile', 'bool', [
        'uintptr_t',
        'uint8 *',
        'uint32',
        koffi.out(koffi.pointer('uint32')),
        koffi.inout(koffi.pointer(OVERLAPPED_STRUCT)),
      ]);
      this.GetOverlappedResult = kernel32.func('GetOverlappedResult', 'bool', [
        'uintptr_t',
        koffi.pointer(OVERLAPPED_STRUCT),
        koffi.out(koffi.pointer('uint32')),
        'bool',
      ]);
      this.CreateEventW = kernel32.func('CreateEventW', 'uintptr_t', [
        'void *',
        'bool',
        'bool',
        'str16',
      ]);
      this.ResetEvent = kernel32.func('ResetEvent', 'bool', ['uintptr_t']);
      this.CancelIo = kernel32.func('CancelIo', 'bool', ['uintptr_t']);
      this.CloseHandle = kernel32.func('CloseHandle', 'bool', ['uintptr_t']);
      this.GetLastError = kernel32.func('GetLastError', 'uint32', []);
      this.ready = true;
    } catch {
      this.ready = false;
    }
  }

  closeDevice() {
    if (this.handle && !isInvalidHandle(this.handle)) {
      try {
        this.CancelIo(this.handle);
      } catch {
        // ignore
      }
      try {
        this.CloseHandle(this.handle);
      } catch {
        // ignore
      }
    }
    this.handle = null;
    this.pid = 0;
    this.pendingRead = false;
    this.prevPsPressed = false;
    if (this.connected) {
      this.connected = false;
      this.onStatus({ connected: false, battery: 0, type: 'sony' });
    }
  }

  tryOpenSonyController() {
    if (!this.ready) return false;
    const guid = { Data1: 0, Data2: 0, Data3: 0, Data4: [0, 0, 0, 0, 0, 0, 0, 0] };
    this.HidD_GetHidGuid(guid);

    const hDev = this.SetupDiGetClassDevsW(
      guid,
      null,
      null,
      DIGCF_PRESENT | DIGCF_DEVICEINTERFACE
    );
    if (isInvalidHandle(hDev)) return false;

    const ifaceData = {
      cbSize: koffi.sizeof(SP_DEVICE_INTERFACE_DATA),
      InterfaceClassGuid: { Data1: 0, Data2: 0, Data3: 0, Data4: [0, 0, 0, 0, 0, 0, 0, 0] },
      Flags: 0,
      Reserved: 0,
    };
    const detailBuf = Buffer.alloc(1024);
    const reqSizeOut = [0];
    // On 64-bit Windows, SP_DEVICE_INTERFACE_DETAIL_DATA_W.cbSize is 8 (6 on 32-bit)
    const detailCbSize = process.arch === 'x64' || process.arch === 'arm64' ? 8 : 6;

    try {
      for (let idx = 0; idx < 128; idx++) {
        ifaceData.cbSize = koffi.sizeof(SP_DEVICE_INTERFACE_DATA);
        if (!this.SetupDiEnumDeviceInterfaces(hDev, null, guid, idx, ifaceData)) break;

        detailBuf.fill(0);
        detailBuf.writeUInt32LE(detailCbSize, 0);
        reqSizeOut[0] = 0;
        const okDetail = this.SetupDiGetDeviceInterfaceDetailW(
          hDev,
          ifaceData,
          detailBuf,
          detailBuf.length,
          reqSizeOut,
          null
        );
        if (!okDetail) continue;

        const pathBytesLen = Math.max(0, Math.min(reqSizeOut[0], detailBuf.length) - 4);
        const devicePath = detailBuf
          .toString('utf16le', 4, 4 + pathBytesLen)
          .replace(/\0+$/, '');
        if (!devicePath || !/vid_054c/i.test(devicePath)) continue;

        const h = this.CreateFileW(
          devicePath,
          GENERIC_READ,
          FILE_SHARE_READ | FILE_SHARE_WRITE,
          null,
          OPEN_EXISTING,
          FILE_FLAG_OVERLAPPED,
          null
        );
        if (isInvalidHandle(h)) continue;

        const attrs = {
          Size: koffi.sizeof(HIDD_ATTRIBUTES),
          VendorID: 0,
          ProductID: 0,
          VersionNumber: 0,
        };
        const okAttr = this.HidD_GetAttributes(h, attrs);
        if (
          okAttr &&
          attrs.VendorID === SONY_VID &&
          (DUALSENSE_PIDS.has(attrs.ProductID) || DUALSHOCK4_PIDS.has(attrs.ProductID))
        ) {
          this.handle = h;
          this.pid = attrs.ProductID;
          if (!this.eventHandle || isInvalidHandle(this.eventHandle)) {
            this.eventHandle = this.CreateEventW(null, true, false, null);
          }
          this.connected = true;
          this.onStatus({ connected: true, battery: 100, type: 'sony' });
          return true;
        }
        this.CloseHandle(h);
      }
    } catch {
      // ignore enumeration errors
    } finally {
      try {
        this.SetupDiDestroyDeviceInfoList(hDev);
      } catch {
        // ignore
      }
    }
    return false;
  }

  issueAsyncRead() {
    if (!this.handle || this.pendingRead) return;
    try {
      this.ResetEvent(this.eventHandle);
      this.overlapped.Internal = 0;
      this.overlapped.InternalHigh = 0;
      this.overlapped.Offset = 0;
      this.overlapped.OffsetHigh = 0;
      this.overlapped.hEvent = this.eventHandle;
      this.readBuf.fill(0);
      const bytesReadOut = [0];
      const immediate = this.ReadFile(
        this.handle,
        this.readBuf,
        this.readBuf.length,
        bytesReadOut,
        this.overlapped
      );
      if (immediate) {
        this.handleReport(bytesReadOut[0]);
      } else {
        const err = this.GetLastError();
        if (err === ERROR_IO_PENDING) {
          this.pendingRead = true;
        } else {
          // Device disconnected
          this.closeDevice();
        }
      }
    } catch {
      this.closeDevice();
    }
  }

  handleReport(len) {
    if (len < 8) return;
    const psNow = parseSonyPsButton(this.pid, this.readBuf, len);
    if (psNow && !this.prevPsPressed) {
      this.onGuide();
    }
    this.prevPsPressed = psNow;
  }

  setMode(mode) {
    if (mode === 'ACTIVE' || mode === 'BG' || mode === 'GAMING') {
      this.mode = mode;
    }
  }

  start() {
    if (this.running || !this.ready) return;
    this.running = true;
    this.scheduleNext(400);
  }

  stop() {
    this.running = false;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    this.closeDevice();
    if (this.eventHandle && !isInvalidHandle(this.eventHandle)) {
      try {
        this.CloseHandle(this.eventHandle);
      } catch {
        // ignore
      }
      this.eventHandle = null;
    }
  }

  scheduleNext(ms) {
    if (!this.running) return;
    this.timer = setTimeout(() => this.tick(), ms);
  }

  tick() {
    if (!this.running) return;
    const now = Date.now();

    if (!this.handle) {
      if (now - this.lastScanAt >= 2500) {
        this.lastScanAt = now;
        if (this.tryOpenSonyController()) {
          this.issueAsyncRead();
        }
      }
      this.scheduleNext(this.handle ? 40 : 2500);
      return;
    }

    // Drain up to 8 queued HID reports per tick (non-blocking)
    for (let burst = 0; burst < 8 && this.handle; burst++) {
      if (this.pendingRead) {
        const bytesReadOut = [0];
        const done = this.GetOverlappedResult(this.handle, this.overlapped, bytesReadOut, false);
        if (!done) {
          const err = this.GetLastError();
          if (err === 996 || err === ERROR_IO_PENDING) {
            break; // Still waiting for next controller packet
          }
          // Disconnected or I/O error
          this.closeDevice();
          break;
        }
        this.pendingRead = false;
        this.handleReport(bytesReadOut[0]);
      }
      this.issueAsyncRead();
      if (this.pendingRead) break;
    }

    const nextMs = this.mode === 'ACTIVE' ? 35 : this.mode === 'BG' ? 60 : 90;
    this.scheduleNext(nextMs);
  }
}

module.exports = { NativeSonyHidMonitor };
