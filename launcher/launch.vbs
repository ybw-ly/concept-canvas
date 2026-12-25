Set sh = CreateObject("WScript.Shell")
sh.CurrentDirectory = "<WORKSPACE>\agentworkplace3\weave\launcher"
sh.Run """C:\nodejs\node.exe"" ""<WORKSPACE>\agentworkplace3\weave\launcher\server.cjs""", 0, False
