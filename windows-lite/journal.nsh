; =====================================================================================================
; Состояние установки: <данные>\update-state. Одна строка UTF-16: «<SHA-256 остатка строки> *<состояние>|<стояла ли программа>|<её номер>|
; <папка копий>|<номер установщика>|<папка программы>». Лежит отдельно от папки программы: пропажа update-old его не затрагивает.
; Запись: временный файл → сброс на диск → замена одним действием Windows (MoveFileEx) → чтение обратно. При сбое остаётся прежнее состояние.
;   PREPARING, BACKUP_STARTED, BACKUP_VERIFIED — программу ещё не трогали;
;   REPLACEMENT_STARTED, REPLACEMENT_VERIFIED, ROLLBACK_STARTED — прервалось: следующий запуск возвращает прежнюю версию и сверяет её;
;   ROLLBACK_VERIFIED, COMMITTED — закончено, осталась уборка; REPAIR_REQUIRED — код 5, без согласия человека ничего не делать.
; =====================================================================================================
!define JOURNAL "${DATA}\update-state"
Var Phase        ; состояние, которое записано сейчас
Var JournalBad   ; 1 — последнюю запись сделать не удалось
Var JournalWhy
Var JState       ; прочитано при запуске: "" — журнала нет, damaged — испорчен или не читается
Var JHad
Var JVer
Var JSlot

; строка на стеке → её SHA-256 (через файл: считает та же функция, что и для файлов программы)
Function TextSha
  Exch $0
  Push $1
  InitPluginsDir
  ClearErrors
  FileOpen $1 "$PLUGINSDIR\line" w
  FileWriteUTF16LE $1 "$0"
  FileClose $1
  ${If} ${Errors}
    StrCpy $0 ""
  ${Else}
    Push "$PLUGINSDIR\line"
    Call FileSha
    Pop $0
  ${EndIf}
  Pop $1
  Exch $0
FunctionEnd

; $R9 не трогается; состояние — на стеке
Function JournalPut
  Exch $0
  Push $1
  Push $2
  Push $3
  Push $4
  StrCpy $JournalBad 1
  StrCpy $JournalWhy "не записано состояние установки"
  !insertmacro Tick
!ifdef QA
  ${If} $QaJournal == $0
    Goto done
  ${EndIf}
!endif
  StrCpy $4 $Slot "" -8        ; previous или reinstall
  ${If} $4 != "previous"
    StrCpy $4 "reinstall"
  ${EndIf}
  StrCpy $1 "$0|$HadOld|$OldVer|$4|${VERSION}|$INSTDIR"
  Push $1
  Call TextSha
  Pop $2
  ${If} $2 != ""
    CreateDirectory "${DATA}"
    ClearErrors
    FileOpen $3 "${JOURNAL}.tmp" w
    ${IfNot} ${Errors}
      FileWriteUTF16LE /BOM $3 "$2 *$1$\r$\n"
      System::Call 'kernel32::FlushFileBuffers(p r3) i .r4'
      FileClose $3
      ${IfNot} ${Errors}
      ${AndIf} $4 != 0
        !insertmacro Tick
        ; 1 — заменить прежний файл, 8 — вернуться только после записи на диск
        System::Call 'kernel32::MoveFileExW(w "${JOURNAL}.tmp", w "${JOURNAL}", i 9) i .r4'
        !insertmacro Tick
        ${If} $4 != 0
          ClearErrors
          FileOpen $3 "${JOURNAL}" r
          FileReadUTF16LE $3 $4
          FileClose $3
          ${If} $4 == "$2 *$1$\r$\n"
            StrCpy $JournalBad 0
            StrCpy $Phase $0
          ${EndIf}
        ${EndIf}
      ${EndIf}
    ${EndIf}
  ${EndIf}
!ifdef QA
  done:
!endif
  ${If} $JournalBad == 1
    Delete "${JOURNAL}.tmp"
    DetailPrint "Состояние $0 не записано"
  ${EndIf}
  ClearErrors
  Pop $4
  Pop $3
  Pop $2
  Pop $1
  Pop $0
FunctionEnd
!macro Journal STATE
  Push "${STATE}"
  Call JournalPut
!macroend

; до следующей черты: $1 — остаток строки, $2 — вырезанное поле
Function JournalField
  Push $3
  Push $4
  StrCpy $2 ""
  StrCpy $4 0
  ${Do}
    StrCpy $3 $1 1 $4
    ${If} $3 == "|"
      StrCpy $2 $1 $4
      IntOp $4 $4 + 1
      StrCpy $1 $1 "" $4
      ${Break}
    ${EndIf}
    ${If} $3 == ""
      StrCpy $2 $1
      StrCpy $1 ""
      ${Break}
    ${EndIf}
    IntOp $4 $4 + 1
  ${Loop}
  Pop $4
  Pop $3
FunctionEnd
Function JournalRead
  Push $0
  Push $1
  Push $2
  StrCpy $JState ""
  StrCpy $JHad ""
  StrCpy $JVer ""
  StrCpy $JSlot "previous"
  Push "${JOURNAL}"
  Call PathKind
  Pop $0
  ${If} $0 != "none"
    StrCpy $JState "damaged"
    ClearErrors
    FileOpen $0 "${JOURNAL}" r
    ${IfNot} ${Errors}
      FileReadUTF16LE $0 $1
      FileClose $0
      StrCpy $0 $1 2 -2
      ${If} $0 == "$\r$\n"
        StrCpy $1 $1 -2
        StrCpy $0 $1 64           ; записанная сумма
        StrCpy $1 $1 "" 66
        Push $1
        Call TextSha
        Pop $2
        ${If} $2 != ""
        ${AndIf} $2 == $0
          Call JournalField
          StrCpy $JState $2
          Call JournalField
          StrCpy $JHad $2
          Call JournalField
          StrCpy $JVer $2
          Call JournalField
          StrCpy $JSlot $2
          Call JournalField
          ${If} $1 != $INSTDIR
            ; установка в другую папку: к этой запись не относится
            StrCpy $JState ""
            StrCpy $JHad ""
            StrCpy $JVer ""
            StrCpy $JSlot "previous"
          ${EndIf}
        ${EndIf}
      ${EndIf}
    ${EndIf}
    ${If} $JState == "damaged"
      DetailPrint "Состояние прошлой установки не читается: проверяю сами файлы"
    ${EndIf}
  ${EndIf}
  ClearErrors
  Pop $2
  Pop $1
  Pop $0
FunctionEnd
Function JournalDrop
  !insertmacro Tick
  Delete "${JOURNAL}.tmp"
  Delete "${JOURNAL}"
  RMDir "${DATA}"               ; только если пуста: после неудачной чистой установки не остаётся следов
  !insertmacro Tick
  ClearErrors
FunctionEnd
; Метки в папках копий появляются прямо перед заменой и снимаются после неё. $0 — есть ли хоть одна, $1 — есть ли у копии программы. $Slot — где нашлись.
!macro MarkIn SLOT CUR
  ${If} ${FileExists} "${DATA}\${SLOT}\${CUR}.old"
  ${OrIf} ${FileExists} "${DATA}\${SLOT}\${CUR}.none"
    StrCpy $0 1
    StrCpy $Slot "${DATA}\${SLOT}"
    ${If} "${CUR}" == "program"
      StrCpy $1 1
    ${EndIf}
  ${EndIf}
!macroend
!macro MarksIn SLOT
  !insertmacro MarkIn ${SLOT} "program"
  !insertmacro MarkIn ${SLOT} "program.sha256"
  !insertmacro MarkIn ${SLOT} "data"
  !insertmacro MarkIn ${SLOT} "data.sha256"
  !insertmacro MarkIn ${SLOT} "version.txt"
!macroend
Function SlotMarks
  StrCpy $0 0
  StrCpy $1 0
  !insertmacro MarksIn previous
  !insertmacro MarksIn reinstall
FunctionEnd
