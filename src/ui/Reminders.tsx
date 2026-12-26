import { useState } from 'react';
import { permission, turnOn } from '../reminders';
import { useStore } from '../store';
import { Switch } from './bits';

export function Reminders() {
  const s = useStore(), [state, setState] = useState(permission), [busy, setBusy] = useState(false), [asked, setAsked] = useState(false), on = !!s.settings.reminders;
  const flip = async (v: boolean) => {
    if (!v) { s.setSettings({ reminders: false }); return; }
    setBusy(true); const p = await turnOn(); setBusy(false); setState(p); setAsked(true); s.setSettings({ reminders: p === 'granted' });
  };
  return (
    <>
      <Switch on={on && state === 'granted'} set={(v) => { if (!busy) void flip(v); }} note="The day’s farm job at 9 am, open tasks at 8 pm, and a note the day before fertilizer is due if there’s no bag in store.">Reminders while Growlist is open</Switch>
      <p className="hint" role="status">{state === 'unsupported' ? 'This browser can’t show reminders from a page. The farm works the same without them.' : state === 'denied' ? 'Your browser is keeping notifications off for this site. You can allow them in its site settings, then turn this on.' : busy ? 'Your browser is asking if Growlist can send notifications.' : on && state === 'granted' ? 'They only appear while the site is open in a tab, and never during a pause.' : asked && state === 'default' ? 'Your browser didn’t allow notifications this time. You can try again whenever you like.' : ''}</p>
    </>
  );
}
