; Crochets de l'installateur NSIS de CV Strategist (voir DECISIONS.md, D-015).
;
; Par défaut, Tauri ne supprime la clé HKCU\Software\CV Strategist\CV Strategist
; (dossier d'installation mémorisé) que si l'utilisateur demande aussi la
; suppression de ses données. La clé restante oriente ensuite un MSI vers le
; dossier de l'ancien utilisateur au lieu de Program Files.
;
; Ce crochet retire seulement ce que l'installateur a écrit (dossier
; d'installation, langue), jamais pendant une mise à jour, et ne touche pas
; aux données de l'utilisateur.
!macro NSIS_HOOK_POSTUNINSTALL
  ${If} $UpdateMode <> 1
    DeleteRegValue SHCTX "${MANUPRODUCTKEY}" ""
    DeleteRegValue SHCTX "${MANUPRODUCTKEY}" "Installer Language"
    DeleteRegKey /ifempty SHCTX "${MANUPRODUCTKEY}"
    DeleteRegKey /ifempty SHCTX "${MANUKEY}"
  ${EndIf}
!macroend
