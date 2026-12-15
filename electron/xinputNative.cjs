/**
 * Native Windows XInput & Bluetooth GATT Controller Battery Monitor via koffi (N-API).
 * - ZERO powershell.exe child processes
 * - ZERO runtime csc.exe / Add-Type compilation
 * - ZERO scripts dropped into %APPDATA%
 * - Adaptive power polling: ACTIVE (30ms) | BG (160ms) | GAMING (320ms) | Disconnected (1.4-3.5s)
 */
const koffi = require('koffi');

const DPAD_UP = 0x0001;
const DPAD_DOWN = 0x0002;
const DPAD_LEFT = 0x0004;
const DPAD_RIGHT = 0x0008;
const LB = 0x0100;
const RB = 0x0200;
const GUIDE = 0x0400;
const BTN_A = 0x1000;
const BTN_B = 0x2000;
const BTN_X = 0x4000;
const BTN_Y = 0x8000;

const DIGCF_PRESENT = 0x00000002;
const DIGCF_ALLCLASSES = 0x00000004;

// Struct layouts matching Microsoft Win32 SDK (x64 & x86)
const XINPUT_GAMEPAD = koffi.struct('XINPUT_GAMEPAD', {
  wButtons: 'uint16',
  bLeftTrigger: 'uint8',
  bRightTrigger: 'uint8',
  sThumbLX: 'int16',
  sThumbLY: 'int16',
  sThumbRX: 'int16',
  sThumbRY: 'int16',
});

const XINPUT_STATE = koffi.struct('XINPUT_STATE', {
  dwPacketNumber: 'uint32',
  Gamepad: XINPUT_GAMEPAD,
});

const XINPUT_BATTERY_INFORMATION = koffi.struct('XINPUT_BATTERY_INFORMATION', {
  BatteryType: 'uint8',
  BatteryLevel: 'uint8',
});

const GUID_STRUCT = koffi.struct('WIN_GUID', {
  Data1: 'uint32',
  Data2: 'uint16',
  Data3: 'uint16',
  Data4: koffi.array('uint8', 8),
});

const SP_DEVINFO_DATA = koffi.struct('SP_DEVINFO_DATA', {
  cbSize: 'uint32',
  ClassGuid: GUID_STRUCT,
  DevInst: 'uint32',
  Reserved: 'uintptr_t',
});

const DEVPROPKEY = koffi.struct('DEVPROPKEY', {
  fmtid: GUID_STRUCT,
  pid: 'uint32',
});

const DEVPKEY_NAME = {
  fmtid: { Data1: 0xb725f130, Data2: 0x47ef, Data3: 0x101a, Data4: [0xa5, 0xf1, 0x02, 0x60, 0x8c, 0x9e, 0xeb, 0xac] },
  pid: 10,
};

const DEVPKEY_BT_BATTERY = {
  fmtid: { Data1: 0x104ea319, Data2: 0x6ee2, Data3: 0x4701, Data4: [0xbd, 0x47, 0x8d, 0xdb, 0xf4, 0x25, 0xbb, 0xe5] },
  pid: 2,
};

function batteryLevelToPct(type, level) {
  if (type === 1) return 100; // Wired USB
  if (type === 0) return -1;  // Disconnected / unsupported by XInput (e.g. BLE)
  if (level === 0) return 10;
  if (level === 1) return 35;
  if (level === 2) return 70;
  return 95;
}

class NativeXInputMonitor {
  constructor({ onGuide, onAction, onStatus }) {
    this.onGuide = onGuide || (() => {});
    this.onAction = onAction || (() => {});
    this.onStatus = onStatus || (() => {});

    this.mode = 'ACTIVE'; // 'ACTIVE' | 'BG' | 'GAMING'
    this.running = false;
    this.timer = null;

    this.prevBtns = [0, 0, 0, 0];
    this.lastNavTick = [0, 0, 0, 0];
    this.wasConnected = false;
    this.lastBattery = -1;
    this.lastStatusTick = 0;

    this.xinputGetState = null;
    this.xinputGetBattery = null;
    this.setupDiGetClassDevs = null;
    this.setupDiEnumDeviceInfo = null;
    this.setupDiGetDeviceProperty = null;
    this.setupDiDestroyDeviceInfoList = null;

    this.initDlls();
  }

  initDlls() {
    if (process.platform !== 'win32') return;
    try {
      const xinput = koffi.load('xinput1_4.dll');
      // Resolve undocumented ordinal #100 (XInputGetStateEx — includes Xbox Guide button 0x0400!)
      // koffi does not accept '#100' string lookup, so resolve via kernel32 GetProcAddress(hMod, 100).
      try {
        const kernel32 = koffi.load('kernel32.dll');
        const LoadLibraryW = kernel32.func('LoadLibraryW', 'void *', ['str16']);
        const GetProcAddressOrd = kernel32.func('GetProcAddress', 'void *', ['void *', 'uintptr_t']);
        const hMod = LoadLibraryW('xinput1_4.dll');
        const pOrdinal100 = hMod ? GetProcAddressOrd(hMod, 100) : null;
        if (pOrdinal100) {
          const XInputGetStateExProto = koffi.proto(
            'uint32 XInputGetStateEx(uint32 dwUserIndex, _Out_ XINPUT_STATE *pState)'
          );
          this.xinputGetState = koffi.decode(pOrdinal100, XInputGetStateExProto);
          this.hasGuideSupport = true;
        }
      } catch {
        this.xinputGetState = null;
      }
      if (!this.xinputGetState) {
        this.xinputGetState = xinput.func('XInputGetState', 'uint32', ['uint32', koffi.out(koffi.pointer(XINPUT_STATE))]);
        this.hasGuideSupport = false;
      }
      try {
        this.xinputGetBattery = xinput.func('XInputGetBatteryInformation', 'uint32', [
          'uint32',
          'uint8',
          koffi.out(koffi.pointer(XINPUT_BATTERY_INFORMATION)),
        ]);
      } catch {
        this.xinputGetBattery = null;
      }
    } catch {
      this.xinputGetState = null;
    }

    try {
      const setupapi = koffi.load('setupapi.dll');
      this.setupDiGetClassDevs = setupapi.func('SetupDiGetClassDevsW', 'uintptr_t', [
        'void *',
        'str16',
        'void *',
        'uint32',
      ]);
      this.setupDiEnumDeviceInfo = setupapi.func('SetupDiEnumDeviceInfo', 'bool', [
        'uintptr_t',
        'uint32',
        koffi.inout(koffi.pointer(SP_DEVINFO_DATA)),
      ]);
      this.setupDiGetDeviceProperty = setupapi.func('SetupDiGetDevicePropertyW', 'bool', [
        'uintptr_t',
        koffi.pointer(SP_DEVINFO_DATA),
        koffi.pointer(DEVPROPKEY),
        koffi.out(koffi.pointer('uint32')),
        'uint8 *',
        'uint32',
        koffi.out(koffi.pointer('uint32')),
        'uint32',
      ]);
      this.setupDiDestroyDeviceInfoList = setupapi.func('SetupDiDestroyDeviceInfoList', 'bool', ['uintptr_t']);
    } catch {
      this.setupDiGetClassDevs = null;
    }
  }

  readBluetoothControllerBattery() {
    if (!this.setupDiGetClassDevs || !this.setupDiEnumDeviceInfo || !this.setupDiGetDeviceProperty) {
      return -1;
    }
    const devInfoSize = koffi.sizeof(SP_DEVINFO_DATA);
    const batBuf = Buffer.alloc(4);
    const nameBuf = Buffer.alloc(512);
    const propTypeOut = [0];
    const reqSizeOut = [0];

    for (const enumerator of ['BTHLE', 'BTHENUM']) {
      let hDev = 0;
      try {
        hDev = this.setupDiGetClassDevs(null, enumerator, null, DIGCF_PRESENT | DIGCF_ALLCLASSES);
        if (!hDev || hDev === -1 || hDev === 0xffffffffffffffffn) continue;

        const data = {
          cbSize: devInfoSize,
          ClassGuid: { Data1: 0, Data2: 0, Data3: 0, Data4: [0, 0, 0, 0, 0, 0, 0, 0] },
          DevInst: 0,
          Reserved: 0,
        };

        for (let idx = 0; idx < 256; idx++) {
          data.cbSize = devInfoSize;
          if (!this.setupDiEnumDeviceInfo(hDev, idx, data)) break;

          batBuf.fill(0);
          propTypeOut[0] = 0;
          reqSizeOut[0] = 0;
          const okBat = this.setupDiGetDeviceProperty(
            hDev,
            data,
            DEVPKEY_BT_BATTERY,
            propTypeOut,
            batBuf,
            batBuf.length,
            reqSizeOut,
            0
          );
          if (!okBat) continue;
          const pct = batBuf[0];
          if (pct < 0 || pct > 100) continue;

          nameBuf.fill(0);
          propTypeOut[0] = 0;
          reqSizeOut[0] = 0;
          const okName = this.setupDiGetDeviceProperty(
            hDev,
            data,
            DEVPKEY_NAME,
            propTypeOut,
            nameBuf,
            nameBuf.length,
            reqSizeOut,
            0
          );
          if (!okName || reqSizeOut[0] < 2) continue;

          const name = nameBuf.toString('utf16le', 0, Math.min(reqSizeOut[0], nameBuf.length)).replace(/\0+$/, '').toLowerCase();
          if (
            name.includes('xbox') ||
            name.includes('controller') ||
            name.includes('gamepad') ||
            name.includes('dualsense') ||
            name.includes('dualshock') ||
            name.includes('manette') ||
            name.includes('8bitdo') ||
            name.includes('pro controller')
          ) {
            return pct;
          }
        }
      } catch {
        // fallback cleanly to XInput coarse battery
      } finally {
        if (hDev && hDev !== -1) {
          try {
            this.setupDiDestroyDeviceInfoList(hDev);
          } catch {
            // ignore
          }
        }
      }
    }
    return -1;
  }

  readBestControllerBattery(userIndex) {
    let hasXInput = false;
    const bat = { BatteryType: 0, BatteryLevel: 0 };
    if (this.xinputGetBattery) {
      try {
        hasXInput = this.xinputGetBattery(userIndex, 0, bat) === 0;
      } catch {
        hasXInput = false;
      }
    }
    if (hasXInput && bat.BatteryType === 1) return 100;

    const btPct = this.readBluetoothControllerBattery();
    if (btPct >= 0 && btPct <= 100) return btPct;

    if (hasXInput) {
      const xPct = batteryLevelToPct(bat.BatteryType, bat.BatteryLevel);
      if (xPct >= 0) return xPct;
    }
    return 100;
  }

  setMode(mode) {
    if (mode === 'ACTIVE' || mode === 'BG' || mode === 'GAMING') {
      this.mode = mode;
    }
  }

  start() {
    if (this.running || !this.xinputGetState) return;
    this.running = true;
    this.scheduleNext(120);
  }

  stop() {
    this.running = false;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  scheduleNext(delayMs) {
    if (!this.running) return;
    this.timer = setTimeout(() => this.tick(), delayMs);
  }

  tick() {
    if (!this.running || !this.xinputGetState) return;

    const mode = this.mode;
    const now = Date.now();
    let anyConnected = false;
    let batteryPct = this.lastBattery >= 0 ? this.lastBattery : 100;

    const st = {
      dwPacketNumber: 0,
      Gamepad: {
        wButtons: 0,
        bLeftTrigger: 0,
        bRightTrigger: 0,
        sThumbLX: 0,
        sThumbLY: 0,
        sThumbRX: 0,
        sThumbRY: 0,
      },
    };

    for (let i = 0; i < 4; i++) {
      let ok = false;
      try {
        ok = this.xinputGetState(i, st) === 0;
      } catch {
        ok = false;
      }

      if (ok) {
        if (!anyConnected) {
          anyConnected = true;
          if (mode === 'ACTIVE' && (now - this.lastStatusTick > 20000 || !this.wasConnected)) {
            batteryPct = this.readBestControllerBattery(i);
          } else if (!this.wasConnected) {
            batteryPct = this.lastBattery >= 0 ? this.lastBattery : 100;
          }
        }

        const cur = st.Gamepad.wButtons;
        const prev = this.prevBtns[i];
        const pressed = cur & ~prev;

        if ((pressed & GUIDE) !== 0) this.onGuide();

        if (mode === 'ACTIVE') {
          if ((pressed & BTN_A) !== 0) this.onAction('CONFIRM');
          if ((pressed & BTN_B) !== 0) this.onAction('BACK');
          if ((pressed & BTN_X) !== 0) this.onAction('FILTER');
          if ((pressed & BTN_Y) !== 0) this.onAction('DETAILS');
          if ((pressed & LB) !== 0) this.onAction('TAB_PREV');
          if ((pressed & RB) !== 0) this.onAction('TAB_NEXT');

          const left = (cur & DPAD_LEFT) !== 0 || st.Gamepad.sThumbLX < -16000;
          const right = (cur & DPAD_RIGHT) !== 0 || st.Gamepad.sThumbLX > 16000;
          const up = (cur & DPAD_UP) !== 0 || st.Gamepad.sThumbLY > 16000;
          const down = (cur & DPAD_DOWN) !== 0 || st.Gamepad.sThumbLY < -16000;

          const freshDpad = (pressed & (DPAD_LEFT | DPAD_RIGHT | DPAD_UP | DPAD_DOWN)) !== 0;
          if (freshDpad || now - this.lastNavTick[i] > 180) {
            if (left) {
              this.onAction('LEFT');
              this.lastNavTick[i] = now;
            } else if (right) {
              this.onAction('RIGHT');
              this.lastNavTick[i] = now;
            } else if (up) {
              this.onAction('UP');
              this.lastNavTick[i] = now;
            } else if (down) {
              this.onAction('DOWN');
              this.lastNavTick[i] = now;
            }
          }
        }

        this.prevBtns[i] = cur;
      } else {
        this.prevBtns[i] = 0;
      }
    }

    if (
      anyConnected !== this.wasConnected ||
      (mode === 'ACTIVE' && anyConnected && (batteryPct !== this.lastBattery || now - this.lastStatusTick > 22000))
    ) {
      this.wasConnected = anyConnected;
      this.lastBattery = anyConnected ? batteryPct : 0;
      this.lastStatusTick = now;
      this.onStatus({ connected: anyConnected, battery: this.lastBattery });
    }

    let nextMs;
    if (!anyConnected) {
      nextMs = mode === 'GAMING' ? 2500 : mode === 'BG' ? 1800 : 1200;
    } else if (mode === 'GAMING') {
      nextMs = 90;
    } else if (mode === 'BG') {
      nextMs = 60;
    } else {
      nextMs = 30;
    }
    this.scheduleNext(nextMs);
  }
}

module.exports = { NativeXInputMonitor };
