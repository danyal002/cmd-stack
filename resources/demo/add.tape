Output resources/cli-add.gif
Source resources/demo/settings.tape

Hide
Type "printf '#!/bin/bash\nnpm ci\nnpm run build\n' > release.sh; clear"
Enter
Sleep 500ms
Show
Sleep 300ms

Type "cmdstack add 'docker compose logs -f ?{service=web}' --name 'Follow logs' --tag docker"
Sleep 500ms
Enter
Sleep 1500ms
Type "cmdstack add --file release.sh --tag deploy"
Sleep 500ms
Enter
Sleep 2500ms
