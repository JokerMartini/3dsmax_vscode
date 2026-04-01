/**
 * Windows API wrapper using koffi for communicating with 3ds Max.
 *
 * Finds the 3ds Max window via EnumWindows, locates the MXS_Scintilla
 * mini listener child window, and sends commands via WM_SETTEXT + WM_CHAR.
 */
import koffi from 'koffi';

// Win32 message constants
export const WM_SETTEXT = 0x000C;
export const WM_CHAR = 0x0102;
export const VK_RETURN = 0x0D;

// Load user32.dll
const user32 = koffi.load('user32.dll');

// Callback type for EnumWindows / EnumChildWindows
const WNDENUMPROC = koffi.proto(
    'int __stdcall WNDENUMPROC(void *hwnd, intptr lParam)'
);

// Win32 function bindings
const _EnumWindows = user32.func(
    'int __stdcall EnumWindows(WNDENUMPROC *cb, intptr lParam)'
);
const _EnumChildWindows = user32.func(
    'int __stdcall EnumChildWindows(void *hwndParent, WNDENUMPROC *cb, intptr lParam)'
);
const _GetWindowTextA = user32.func(
    '__stdcall', 'GetWindowTextA', 'int',
    ['void *', 'uint8 *', 'int']
);
const _GetClassNameA = user32.func(
    '__stdcall', 'GetClassNameA', 'int',
    ['void *', 'uint8 *', 'int']
);

// Two SendMessageA variants: one for string lParam, one for integer lParam
const _SendMessageStr = user32.func(
    '__stdcall', 'SendMessageA', 'intptr',
    ['void *', 'uint32', 'uintptr', 'str']
);
const _SendMessageInt = user32.func(
    '__stdcall', 'SendMessageA', 'intptr',
    ['void *', 'uint32', 'uintptr', 'intptr']
);

/** Opaque window handle type (koffi external pointer) */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type HWND = any;

export interface MaxWindow {
    label: string;
    hwnd: HWND;
}

/**
 * Get the window title text for a given window handle.
 */
function getWindowText(hwnd: HWND): string {
    const buf = Buffer.alloc(256);
    const len = _GetWindowTextA(hwnd, buf, 256);
    if (len > 0) {
        return buf.toString('utf-8', 0, len);
    }
    return '';
}

/**
 * Get the window class name for a given window handle.
 */
function getClassName(hwnd: HWND): string {
    const buf = Buffer.alloc(256);
    const len = _GetClassNameA(hwnd, buf, 256);
    if (len > 0) {
        return buf.toString('utf-8', 0, len);
    }
    return '';
}

/**
 * Find all top-level windows whose title contains "Autodesk 3ds Max".
 */
export function findMaxWindows(): MaxWindow[] {
    const windows: MaxWindow[] = [];

    _EnumWindows((hwnd: HWND, _lParam: number) => {
        const title = getWindowText(hwnd);
        if (title.includes('Autodesk 3ds Max')) {
            windows.push({ label: title, hwnd });
        }
        return 1; // continue enumeration
    }, 0);

    return windows;
}

/**
 * Find the MXS_Scintilla child window (MAXScript mini listener)
 * within a 3ds Max main window.
 */
export function findListener(maxHwnd: HWND): HWND | null {
    const listeners: HWND[] = [];

    _EnumChildWindows(maxHwnd, (hwnd: HWND, _lParam: number) => {
        const cls = getClassName(hwnd);
        if (cls.includes('MXS_Scintilla')) {
            listeners.push(hwnd);
        }
        return 1; // continue enumeration
    }, 0);

    return listeners.length > 0 ? listeners[0] : null;
}

/**
 * Send text to a window via WM_SETTEXT.
 */
export function sendText(hwnd: HWND, text: string): void {
    _SendMessageStr(hwnd, WM_SETTEXT, 0, text);
}

/**
 * Send a key character to a window via WM_CHAR.
 */
export function sendChar(hwnd: HWND, charCode: number): void {
    _SendMessageInt(hwnd, WM_CHAR, charCode, 0);
}
