# Used by every recording
Set Shell "zsh"
Set FontSize 22
Set Width 1200
Set Height 520
Set Padding 28
Set WindowBar Colorful
Set BorderRadius 12
Set Margin 0
Set Theme "Dracula+"
Set TypingSpeed 45ms

Hide
# A temporary home directory, so that your own commands are not used
Type "STACK=$PWD/resources/demo/stack.json; export HOME=$(mktemp -d) PS1='%F{cyan}❯%f '; cd && git init -q && cmdstack import $STACK > /dev/null; clear"
Enter
Sleep 1500ms
Show
Sleep 500ms
