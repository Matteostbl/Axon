/**
 * Native Windows Core Audio Device Manager via koffi (ole32.dll + kernel32.dll).
 * - Enumerates active Windows audio output devices (IMMDeviceEnumerator)
 * - Automatically switches Windows default audio output to the user's chosen Console Mode
 *   device (e.g. HDMI TV) via IPolicyConfig::SetDefaultEndpoint
 * - Automatically restores the original desktop audio device (e.g. headset/speakers) on exit or quit!
 * - ZERO PowerShell, ZERO external binaries, ZERO antivirus false positives.
 */
const koffi = require('koffi');

const CLSCTX_ALL = 23;
const E_RENDER = 0;
const DEVICE_STATE_ACTIVE = 1;
const STGM_READ = 0;
const VT_LPWSTR = 31;

let initialized = false;
let CoInitializeEx = null;
let CoCreateInstance = null;
let CoTaskMemFree = null;
let PropVariantClear = null;
let lstrlenW = null;
let RtlMoveMemory = null;

let EnumAudioEndpointsProto = null;
let GetDefaultAudioEndpointProto = null;
let GetCountProto = null;
let ItemProto = null;
let OpenPropertyStoreProto = null;
let GetIdProto = null;
let GetValueProto = null;
let ReleaseProto = null;
let SetDefaultEndpointProto = null;

function parseGuid(str) {
  const clean = str.replace(/[{}-]/g, '');
  const d1 = parseInt(clean.slice(0, 8), 16);
  const d2 = parseInt(clean.slice(8, 12), 16);
  const d3 = parseInt(clean.slice(12, 16), 16);
  const d4 = [];
  for (let i = 16; i < 32; i += 2) {
    d4.push(parseInt(clean.slice(i, i + 2), 16));
  }
  return { Data1: d1, Data2: d2, Data3: d3, Data4: d4 };
}

const CLSID_MMDeviceEnumerator = parseGuid('{BCDE0395-E52F-467C-8E3D-C4579291692E}');
const IID_IMMDeviceEnumerator = parseGuid('{A95664D2-9614-4F35-A746-DE8DB63617E6}');
const CLSID_PolicyConfigClient = parseGuid('{870af99c-171d-4f9e-af0d-e63df40c2bc9}');
const IID_IPolicyConfig = parseGuid('{f8679f50-850a-41cf-9c72-430f290290c8}');
const PKEY_Device_FriendlyName = {
  fmtid: parseGuid('{a45c254e-df1c-4efd-8020-67d146a850e0}'),
  pid: 14,
};

function initComApi() {
  if (initialized || process.platform !== 'win32') return initialized;
  try {
    const ole32 = koffi.load('ole32.dll');
    const kernel32 = koffi.load('kernel32.dll');

    const GUID = koffi.struct('AXON_AUDIO_GUID', {
      Data1: 'uint32',
      Data2: 'uint16',
      Data3: 'uint16',
      Data4: koffi.array('uint8', 8),
    });
    const PROPERTYKEY = koffi.struct('AXON_AUDIO_PROPERTYKEY', {
      fmtid: GUID,
      pid: 'uint32',
    });

    CoInitializeEx = ole32.func('CoInitializeEx', 'int32', ['void *', 'uint32']);
    CoCreateInstance = ole32.func('CoCreateInstance', 'int32', [
      koffi.pointer(GUID),
      'void *',
      'uint32',
      koffi.pointer(GUID),
      koffi.out(koffi.pointer('void *')),
    ]);
    CoTaskMemFree = ole32.func('CoTaskMemFree', 'void', ['uintptr_t']);
    PropVariantClear = ole32.func('PropVariantClear', 'int32', ['uint8 *']);

    lstrlenW = kernel32.func('lstrlenW', 'int32', ['uintptr_t']);
    RtlMoveMemory = kernel32.func('RtlMoveMemory', 'void', ['uint8 *', 'uintptr_t', 'size_t']);

    EnumAudioEndpointsProto = koffi.proto(
      'int32 AxonEnumAudioEndpoints(void *self, uint32 dataFlow, uint32 stateMask, _Out_ void **ppDevices)'
    );
    GetDefaultAudioEndpointProto = koffi.proto(
      'int32 AxonGetDefaultAudioEndpoint(void *self, uint32 dataFlow, uint32 role, _Out_ void **ppDevice)'
    );
    GetCountProto = koffi.proto('int32 AxonGetCount(void *self, _Out_ uint32 *pcDevices)');
    ItemProto = koffi.proto('int32 AxonItem(void *self, uint32 nDevice, _Out_ void **ppDevice)');
    OpenPropertyStoreProto = koffi.proto(
      'int32 AxonOpenPropertyStore(void *self, uint32 stgmAccess, _Out_ void **ppProperties)'
    );
    GetIdProto = koffi.proto('int32 AxonGetId(void *self, _Out_ uintptr_t *ppstrId)');
    GetValueProto = koffi.proto(
      'int32 AxonGetValue(void *self, AXON_AUDIO_PROPERTYKEY *key, uint8 *pv)'
    );
    ReleaseProto = koffi.proto('uint32 AxonRelease(void *self)');
    SetDefaultEndpointProto = koffi.proto(
      'int32 AxonSetDefaultEndpoint(void *self, str16 wszDeviceId, uint32 role)'
    );

    // Ensure COM is initialized on the calling thread (safe if already initialized in STA/MTA)
    try {
      CoInitializeEx(null, 0);
    } catch {
      // ignore RPC_E_CHANGED_MODE
    }

    initialized = true;
    void PROPERTYKEY;
  } catch {
    initialized = false;
  }
  return initialized;
}

function getVtableFn(objPtr, slotIndex, proto) {
  const vtablePtr = koffi.decode(objPtr, 'void *');
  const fnPtrs = koffi.decode(vtablePtr, koffi.array('void *', slotIndex + 1));
  return koffi.decode(fnPtrs[slotIndex], proto);
}

function releaseCom(ptr) {
  if (!ptr) return;
  try {
    getVtableFn(ptr, 2, ReleaseProto)(ptr);
  } catch {
    // ignore
  }
}

function readWideString(addr) {
  if (!addr) return '';
  try {
    const len = lstrlenW(addr);
    if (len <= 0 || len > 1024) return '';
    const buf = Buffer.alloc(len * 2);
    RtlMoveMemory(buf, addr, len * 2);
    return buf.toString('utf16le');
  } catch {
    return '';
  }
}

function readDeviceInfo(pDev) {
  const idOut = [0n];
  let id = '';
  try {
    if (getVtableFn(pDev, 5, GetIdProto)(pDev, idOut) === 0 && idOut[0]) {
      id = readWideString(idOut[0]);
      CoTaskMemFree(idOut[0]);
    }
  } catch {
    return null;
  }
  if (!id) return null;

  let name = id;
  const pStoreOut = [null];
  try {
    if (getVtableFn(pDev, 4, OpenPropertyStoreProto)(pDev, STGM_READ, pStoreOut) === 0 && pStoreOut[0]) {
      const pv = Buffer.alloc(32);
      if (getVtableFn(pStoreOut[0], 5, GetValueProto)(pStoreOut[0], PKEY_Device_FriendlyName, pv) === 0) {
        if (pv.readUInt16LE(0) === VT_LPWSTR) {
          const strAddr = pv.readBigUInt64LE(8);
          const friendly = readWideString(strAddr);
          if (friendly) name = friendly;
        }
        PropVariantClear(pv);
      }
      releaseCom(pStoreOut[0]);
    }
  } catch {
    // keep id fallback
  }

  return { id, name };
}

function setWindowsDefaultAudioEndpoint(deviceId) {
  if (!initComApi() || !deviceId) return false;
  const pPolOut = [null];
  try {
    const hr = CoCreateInstance(
      CLSID_PolicyConfigClient,
      null,
      CLSCTX_ALL,
      IID_IPolicyConfig,
      pPolOut
    );
    if (hr !== 0 || !pPolOut[0]) return false;

    const setDef = getVtableFn(pPolOut[0], 13, SetDefaultEndpointProto);
    // Switch across all 3 Windows audio roles: eConsole (0), eMultimedia (1), eCommunications (2)
    const hr0 = setDef(pPolOut[0], deviceId, 0);
    setDef(pPolOut[0], deviceId, 1);
    setDef(pPolOut[0], deviceId, 2);
    return hr0 === 0;
  } catch {
    return false;
  } finally {
    releaseCom(pPolOut[0]);
  }
}

class AudioManager {
  constructor() {
    this.savedDesktopAudioId = null;
    this.activeSwitchedAudioId = null;
  }

  getDefaultAudioDeviceId() {
    if (!initComApi()) return null;
    const pEnumOut = [null];
    const pDefOut = [null];
    try {
      if (
        CoCreateInstance(
          CLSID_MMDeviceEnumerator,
          null,
          CLSCTX_ALL,
          IID_IMMDeviceEnumerator,
          pEnumOut
        ) !== 0 ||
        !pEnumOut[0]
      ) {
        return null;
      }
      if (
        getVtableFn(pEnumOut[0], 4, GetDefaultAudioEndpointProto)(
          pEnumOut[0],
          E_RENDER,
          0,
          pDefOut
        ) !== 0 ||
        !pDefOut[0]
      ) {
        return null;
      }
      return readDeviceInfo(pDefOut[0])?.id || null;
    } catch {
      return null;
    } finally {
      releaseCom(pDefOut[0]);
      releaseCom(pEnumOut[0]);
    }
  }

  getAvailableAudioDevices() {
    if (!initComApi()) return [];
    const pEnumOut = [null];
    const pCollOut = [null];
    const results = [];
    try {
      if (
        CoCreateInstance(
          CLSID_MMDeviceEnumerator,
          null,
          CLSCTX_ALL,
          IID_IMMDeviceEnumerator,
          pEnumOut
        ) !== 0 ||
        !pEnumOut[0]
      ) {
        return [];
      }

      const defaultId = this.getDefaultAudioDeviceId();

      if (
        getVtableFn(pEnumOut[0], 3, EnumAudioEndpointsProto)(
          pEnumOut[0],
          E_RENDER,
          DEVICE_STATE_ACTIVE,
          pCollOut
        ) !== 0 ||
        !pCollOut[0]
      ) {
        return [];
      }

      const countOut = [0];
      getVtableFn(pCollOut[0], 3, GetCountProto)(pCollOut[0], countOut);
      const count = Math.min(countOut[0] || 0, 32);

      for (let i = 0; i < count; i++) {
        const pDevOut = [null];
        if (getVtableFn(pCollOut[0], 4, ItemProto)(pCollOut[0], i, pDevOut) === 0 && pDevOut[0]) {
          const info = readDeviceInfo(pDevOut[0]);
          if (info) {
            results.push({
              id: info.id,
              name: info.name,
              isDefault: info.id === defaultId,
            });
          }
          releaseCom(pDevOut[0]);
        }
      }
    } catch {
      // return whatever was enumerated cleanly
    } finally {
      releaseCom(pCollOut[0]);
      releaseCom(pEnumOut[0]);
    }
    return results;
  }

  activateConsoleAudioDevice(consoleAudioDeviceId) {
    if (process.platform !== 'win32') return false;
    if (!consoleAudioDeviceId || consoleAudioDeviceId === 'auto') return false;
    if (this.activeSwitchedAudioId === consoleAudioDeviceId) return true;

    const currentDefault = this.getDefaultAudioDeviceId();
    if (!currentDefault || currentDefault === consoleAudioDeviceId) {
      return false;
    }

    if (!this.savedDesktopAudioId) {
      this.savedDesktopAudioId = currentDefault;
    }

    const ok = setWindowsDefaultAudioEndpoint(consoleAudioDeviceId);
    if (ok) {
      this.activeSwitchedAudioId = consoleAudioDeviceId;
      return true;
    }
    return false;
  }

  restoreOriginalAudioDevice() {
    if (process.platform !== 'win32' || !this.savedDesktopAudioId) return false;
    const orig = this.savedDesktopAudioId;
    this.savedDesktopAudioId = null;
    this.activeSwitchedAudioId = null;
    return setWindowsDefaultAudioEndpoint(orig);
  }
}

module.exports = { AudioManager };
