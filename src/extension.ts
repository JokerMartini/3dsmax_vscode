import * as vscode from 'vscode';
import { MaxConnection } from './maxConnection';
import { sendFile, sendSelection, cleanupTempFiles } from './commands';

let connection: MaxConnection;

export function activate(context: vscode.ExtensionContext): void {
    connection = new MaxConnection();

    context.subscriptions.push(
        vscode.commands.registerCommand(
            '3dsmax-vscode.sendFile',
            () => sendFile(connection)
        ),
        vscode.commands.registerCommand(
            '3dsmax-vscode.sendSelection',
            () => sendSelection(connection)
        ),
        vscode.commands.registerCommand(
            '3dsmax-vscode.selectInstance',
            () => connection.selectInstance()
        ),
        connection
    );
}

export function deactivate(): void {
    cleanupTempFiles();
}
