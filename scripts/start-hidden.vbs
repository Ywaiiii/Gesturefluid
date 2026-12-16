Set fso = CreateObject("Scripting.FileSystemObject")
Set sh = CreateObject("WScript.Shell")
root = fso.GetParentFolderName(fso.GetParentFolderName(WScript.ScriptFullName))
sh.CurrentDirectory = root
mode = "--no-open"
If WScript.Arguments.Count > 0 Then
  If LCase(WScript.Arguments(0)) = "open" Then mode = "--open"
End If
nodeExe = "node"
pf = sh.ExpandEnvironmentStrings("%ProgramFiles%") & "\nodejs\node.exe"
If fso.FileExists(pf) Then nodeExe = """" & pf & """"
sh.Run nodeExe & " """ & root & "\server.mjs"" " & mode, 0, False
