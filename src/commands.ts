/**
 * Command implementations for sending code to 3ds Max.
 */
import * as vscode from 'vscode';
import * as path from 'path';
import * as fs from 'fs';
import * as os from 'os';
import { MaxConnection } from './maxConnection';

const MAXSCRIPT_EXTENSIONS = ['.ms', '.mcr', '.mse', '.mzp'];
const PYTHON_EXTENSIONS = ['.py'];

function isMaxScript(filePath: string): boolean {
    return MAXSCRIPT_EXTENSIONS.includes(path.extname(filePath).toLowerCase());
}

function isPython(filePath: string): boolean {
    return PYTHON_EXTENSIONS.includes(path.extname(filePath).toLowerCase());
}

type LangType = 'maxscript' | 'python';

function getLanguageType(languageId: string): LangType | null {
    if (languageId === 'maxscript') { return 'maxscript'; }
    if (languageId === 'python') { return 'python'; }
    return null;
}

/**
 * Build the MaxScript command string for executing a file.
 * MaxScript: fileIn @"path"
 * Python:    python.executeFile @"path"
 */
function buildFileCommand(filePath: string): string | null {
    if (isMaxScript(filePath)) {
        return `fileIn @"${filePath}"`;
    }
    if (isPython(filePath)) {
        return `python.executeFile @"${filePath}"`;
    }
    return null;
}

// Temp file management
const tempFiles = new Map<string, string>();

function getTempFilePath(ext: string): string {
    if (!tempFiles.has(ext)) {
        const tempDir = os.tmpdir();
        tempFiles.set(ext, path.join(tempDir, `vscode-3dsmax-temp${ext}`));
    }
    return tempFiles.get(ext)!;
}

function writeTempFile(content: string, ext: string): string {
    const filePath = getTempFilePath(ext);
    fs.writeFileSync(filePath, content, 'utf-8');
    return filePath;
}

export function cleanupTempFiles(): void {
    for (const [, filePath] of tempFiles) {
        try { fs.unlinkSync(filePath); } catch { /* ignore */ }
    }
    tempFiles.clear();
}

/**
 * Prompt the user to choose MaxScript or Python when language
 * cannot be auto-detected.
 */
async function promptLanguage(): Promise<LangType | null> {
    const picked = await vscode.window.showQuickPick(
        ['MaxScript', 'Python'],
        { placeHolder: 'Select language for this file' }
    );
    if (!picked) { return null; }
    return picked === 'MaxScript' ? 'maxscript' : 'python';
}

/**
 * Resolve the language type for the current document, falling back
 * to file extension and then user prompt.
 */
async function resolveLanguage(doc: vscode.TextDocument): Promise<LangType | null> {
    // Try VS Code language ID first
    const langType = getLanguageType(doc.languageId);
    if (langType) { return langType; }

    // Try file extension
    if (!doc.isUntitled) {
        if (isMaxScript(doc.fileName)) { return 'maxscript'; }
        if (isPython(doc.fileName)) { return 'python'; }
    }

    // Ask the user
    return promptLanguage();
}

/**
 * Send the entire active file to 3ds Max.
 */
export async function sendFile(connection: MaxConnection): Promise<void> {
    const editor = vscode.window.activeTextEditor;
    if (!editor) {
        vscode.window.showWarningMessage('3ds Max: No active editor.');
        return;
    }

    const doc = editor.document;
    let filePath: string;

    if (doc.isUntitled) {
        // Untitled file — determine language and save to temp
        const langType = await resolveLanguage(doc);
        if (!langType) { return; }
        const ext = langType === 'maxscript' ? '.ms' : '.py';
        filePath = writeTempFile(doc.getText(), ext);
    } else if (doc.isDirty) {
        // Unsaved changes — save first
        await doc.save();
        filePath = doc.fileName;
    } else {
        filePath = doc.fileName;
    }

    const cmd = buildFileCommand(filePath);
    if (!cmd) {
        vscode.window.showWarningMessage(
            '3ds Max: Unsupported file type. Use .ms, .mcr, .mse, .mzp, or .py files.'
        );
        return;
    }

    const success = await connection.sendCommand(cmd);
    if (success) {
        vscode.window.setStatusBarMessage(
            `3ds Max: Sent ${path.basename(filePath)}`, 3000
        );
    }
}

/**
 * Send the current selection (or current line) to 3ds Max.
 */
export async function sendSelection(connection: MaxConnection): Promise<void> {
    const editor = vscode.window.activeTextEditor;
    if (!editor) {
        vscode.window.showWarningMessage('3ds Max: No active editor.');
        return;
    }

    const doc = editor.document;
    const config = vscode.workspace.getConfiguration('3dsmax-vscode');
    const extendSelection = config.get<boolean>('extendSelectionToFullLines', true);
    const wrapInParens = config.get<boolean>('wrapSelectionInParentheses', true);

    // Determine text to send
    const selection = editor.selection;
    let text: string;

    if (selection.isEmpty) {
        // No selection — use current line
        text = doc.lineAt(selection.active.line).text.trim();
    } else if (extendSelection) {
        // Extend to full lines
        const startLine = doc.lineAt(selection.start.line);
        const endLine = doc.lineAt(selection.end.line);
        text = doc.getText(new vscode.Range(startLine.range.start, endLine.range.end));
    } else {
        text = doc.getText(selection);
    }

    if (!text || text.trim().length === 0) {
        vscode.window.showWarningMessage('3ds Max: No text to send.');
        return;
    }

    // Determine language
    const langType = await resolveLanguage(doc);
    if (!langType) { return; }

    // Single-line MaxScript from current line: send directly to listener
    const isSingleLine = !text.includes('\n');
    if (langType === 'maxscript' && isSingleLine && selection.isEmpty) {
        const success = await connection.sendCommand(text);
        if (success) {
            vscode.window.setStatusBarMessage('3ds Max: Sent line', 3000);
        }
        return;
    }

    // Multi-line or Python: write to temp file and execute via fileIn/python.executeFile
    const ext = langType === 'maxscript' ? '.ms' : '.py';
    let content = text;

    // Wrap MaxScript in parentheses for local scope
    if (langType === 'maxscript' && wrapInParens) {
        content = `(\n${text}\n)`;
    }

    const tempFile = writeTempFile(content, ext);
    const cmd = buildFileCommand(tempFile);
    if (cmd) {
        const success = await connection.sendCommand(cmd);
        if (success) {
            vscode.window.setStatusBarMessage('3ds Max: Sent selection', 3000);
        }
    }
}
