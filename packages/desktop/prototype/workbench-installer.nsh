; electron-builder falls back to the npm name for non-ASCII product names.
!undef APP_FILENAME
!define APP_FILENAME "${PRODUCT_FILENAME}"

!macro customInstall
  SetOutPath "$INSTDIR"
  CreateShortCut "$DESKTOP\ESG 工作台.lnk" "$appExe" "--workbench=esg"
  WinShell::SetLnkAUMI "$DESKTOP\ESG 工作台.lnk" "${APP_ID}"
  CreateShortCut "$DESKTOP\ABS 工作台.lnk" "$appExe" "--workbench=abs"
  WinShell::SetLnkAUMI "$DESKTOP\ABS 工作台.lnk" "${APP_ID}"
!macroend

!macro customUnInstall
  ${ifNot} ${isUpdated}
    WinShell::UninstShortcut "$DESKTOP\ESG 工作台.lnk"
    Delete "$DESKTOP\ESG 工作台.lnk"
    WinShell::UninstShortcut "$DESKTOP\ABS 工作台.lnk"
    Delete "$DESKTOP\ABS 工作台.lnk"
  ${endIf}
!macroend
