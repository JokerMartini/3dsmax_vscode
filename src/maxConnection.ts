/**
 * Manages the connection to a running 3ds Max instance.
 * Provides status bar UI and the high-level sendCommand API.
 */
import * as vscode from 'vscode';
import * as winapi from './winapi';

export interface MaxInstance {
    label: string;
    hwnd: winapi.HWND;
}

export class MaxConnection implements vscode.Disposable {
    private _currentInstance: MaxInstance | undefined;
    private _statusBarItem: vscode.StatusBarItem;

    constructor() {
        this._statusBarItem = vscode.window.createStatusBarItem(
            vscode.StatusBarAlignment.Left,
            100
        );
        this._statusBarItem.command = '3dsmax-vscode.selectInstance';
        this.updateStatusBar();
        this._statusBarItem.show();
    }

    get isConnected(): boolean {
        return this._currentInstance !== undefined;
    }

    private updateStatusBar(): void {
        if (this._currentInstance) {
            const version = this.extractMaxVersion(this._currentInstance.label);
            this._statusBarItem.text = `$(plug) 3ds Max: ${version}`;
            this._statusBarItem.tooltip = this._currentInstance.label;
        } else {
            this._statusBarItem.text = '$(debug-disconnect) 3ds Max: Not Connected';
            this._statusBarItem.tooltip = 'Click to select a 3ds Max instance';
        }
    }

    private extractMaxVersion(title: string): string {
        const match = title.match(/Autodesk 3ds Max (\d{4})/);
        return match ? match[1] : 'Connected';
    }

    /**
     * Prompt user to select a 3ds Max instance.
     * Auto-selects if only one instance is running.
     */
    async selectInstance(): Promise<boolean> {
        const windows = winapi.findMaxWindows();

        if (windows.length === 0) {
            vscode.window.showWarningMessage(
                '3ds Max: No running 3ds Max instances found.'
            );
            this._currentInstance = undefined;
            this.updateStatusBar();
            return false;
        }

        if (windows.length === 1) {
            this._currentInstance = windows[0];
            this.updateStatusBar();
            vscode.window.showInformationMessage(
                `3ds Max: Connected to ${this._currentInstance.label}`
            );
            return true;
        }

        // Multiple instances — show picker
        const picked = await vscode.window.showQuickPick(
            windows.map(w => ({ label: w.label, hwnd: w.hwnd })),
            { placeHolder: 'Select a 3ds Max instance' }
        );

        if (!picked) {
            return false;
        }

        this._currentInstance = picked;
        this.updateStatusBar();
        vscode.window.showInformationMessage(
            `3ds Max: Connected to ${this._currentInstance.label}`
        );
        return true;
    }

    /**
     * Ensure we have a valid connection, reconnecting if needed.
     */
    private async ensureConnection(): Promise<boolean> {
        if (this._currentInstance) {
            // Verify the instance is still alive
            const listener = winapi.findListener(this._currentInstance.hwnd);
            if (listener) {
                return true;
            }
            // Instance closed
            this._currentInstance = undefined;
            this.updateStatusBar();
        }
        return await this.selectInstance();
    }

    /**
     * Send a command string to the connected 3ds Max instance.
     * Returns true on success, false on failure.
     */
    async sendCommand(cmd: string): Promise<boolean> {
        if (!await this.ensureConnection()) {
            return false;
        }

        try {
            const listener = winapi.findListener(this._currentInstance!.hwnd);
            if (!listener) {
                vscode.window.showErrorMessage(
                    '3ds Max: MAXScript Listener not found. Is the Listener open? (F11 in 3ds Max)'
                );
                this._currentInstance = undefined;
                this.updateStatusBar();
                return false;
            }

            winapi.sendText(listener, cmd + '\r\n');
            winapi.sendChar(listener, winapi.VK_RETURN);
            return true;
        } catch (e: unknown) {
            const msg = e instanceof Error ? e.message : String(e);
            vscode.window.showErrorMessage(
                `3ds Max: Failed to send command — ${msg}`
            );
            this._currentInstance = undefined;
            this.updateStatusBar();
            return false;
        }
    }

    dispose(): void {
        this._statusBarItem.dispose();
    }
}
