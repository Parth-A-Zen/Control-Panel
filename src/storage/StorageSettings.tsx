import { useEffect, useState } from 'react'
import { BIN } from '../ui/TileMenu.tsx'
import { countText, sizeText } from '../ui/format.ts'
import { Icon, FOLDER } from '../ui/icons.tsx'
import { Moves } from '../ui/moves.ts'
import { HERE, inApp } from './disk.ts'
import { ask, chooseFolder, emptyTrash, reconnect, trashSize, useStorage } from './sync.ts'
import './storage.css'

const WORDS = { opening: 'Opening', none: 'Not possible in this browser', off: 'No folder yet', on: inApp ? 'Everything is saved here' : 'Connected', locked: 'Not connected', stuck: 'Not connected', asking: 'Waiting for your choice' }

export function StorageSettings() {
  const { name, why, unsaved, ...now } = useStorage()
  const at = now.at === 'off' && name ? 'opening' : now.at
  const [trash, setTrash] = useState<{ count: number; size: number } | null>(null)
  const measure = () => trashSize().then(setTrash, () => setTrash(null))
  useEffect(() => {
    if (at === 'on') void measure()
    else setTrash(null)
  }, [at, name])
  const apart = ['locked', 'stuck', 'asking'].includes(at)
  const status = `${WORDS[at]}${unsaved ? ', some changes are not in it yet' : ''}`
  const button = at === 'locked' ? 'Reconnect' : at === 'stuck' ? 'Try again' : 'Choose'
  const choose = name ? 'Change folder' : 'Choose folder'
  const about = at === 'none' ? 'Everything stays in this browser, and clearing its data deletes it. Chrome and Edge can keep it in a folder.'
    : at === 'off' ? 'Everything is only in this browser now, and clearing its data deletes it. In a folder you can see it, copy it and back it up.'
    : at === 'stuck' ? `${why} Changes are kept in ${HERE} until then.`
    : 'Your files are in Files, the whiteboard in Whiteboard and everything else in control-panel.json. Backups has a copy of the data for each of the last 14 days. Nothing else in the folder is touched.'

  return (
    <fieldset className="storage">
      <Moves when={`${name} ${status} ${about} ${trash?.count} ${trash?.size}`} />
      <legend>Folder on this computer</legend>
      <div className="storage-card" data-glide>
        <span className="storage-art" data-on={at === 'on'}><Icon path={FOLDER} /></span>
        <span>
          <b key={name} data-glide>{name || 'This browser'}</b>
          <small role="status"><span key={status} data-glide>{status}</span></small>
        </span>
        {apart && <button data-glide onClick={() => void reconnect()}><span key={button} data-glide>{button}</span></button>}
        {at !== 'none' && <button className={`storage-choose ${name && 'storage-calm'}`} onClick={() => void chooseFolder()}><span key={choose} data-glide>{choose}</span></button>}
      </div>
      <p data-glide key={about}>{about}</p>
      {trash && (
        <div className="storage-card" data-glide>
          <span className="storage-art"><Icon path={BIN} /></span>
          <span>
            <b>Trash</b>
            <small><span key={`${trash.count} ${trash.size}`} data-glide>{trash.count ? `${countText(trash.count)}, ${sizeText(trash.size)}` : 'Empty'}</span></small>
          </span>
          <button className="storage-calm" disabled={!trash.count} onClick={async () => {
            if (!(await ask({ title: 'Empty the trash?', text: `${countText(trash.count)}, ${sizeText(trash.size)}. This cannot be undone.`, choices: [{ id: 'yes', name: 'Empty trash' }] }))) return
            await emptyTrash()
            await measure()
          }}>Empty trash</button>
        </div>
      )}
    </fieldset>
  )
}
