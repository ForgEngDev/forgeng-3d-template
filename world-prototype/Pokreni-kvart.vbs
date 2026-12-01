Option Explicit
Dim shell, fs, result
Set shell = CreateObject("WScript.Shell")
Set fs = CreateObject("Scripting.FileSystemObject")
shell.CurrentDirectory = fs.GetParentFolderName(WScript.ScriptFullName)
result = shell.Run("node.exe tools\preview-background.mjs", 0, True)
If result <> 0 Then MsgBox "Pokretanje nije uspelo. Detalji su u preview-server.log.", vbExclamation, "ForgeNG Obala"
