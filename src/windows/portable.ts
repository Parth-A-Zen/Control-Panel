import { copyFileSync, mkdirSync } from 'node:fs'

// Only the app itself is put there. A Data that is there already is not touched.
const to = 'dist-app/Control Panel'
mkdirSync(to, { recursive: true })
copyFileSync('src/windows/target/release/Control Panel.exe', `${to}/Control Panel.exe`)
console.log(`The app is in ${to}`)
