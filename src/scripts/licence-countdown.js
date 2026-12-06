/* The licence countdown the owner asked for.

   Settings → License shows, under the key, how long is left:

       10 days left  ·  Your Serial key expires on 2026-11-28
        9 days left  ·  Your Serial key expires on 2026-11-28
        1 day left   ·  Your Serial key expires tomorrow
        0 days left  ·  Your Serial key expires today
       The Serial key has expired
       2 minutes left ·  Your Serial key expires today at 07:40 UTC

   The days are what `license.js` already works out for the sign-in screen; this
   module only puts them into the words above, in the user's language, so both
   screens say the same number on the same day.

   A licence that ends at a time (the 10 Minutes plan) is counted in minutes: a
   ten-minute key must not read "1 day left" for its ten minutes of life. */

const MINUTE_MS = 60000;
const DAY_MS = 86400000;

// Day number (UTC) of a moment, counted in whole days since 2025-01-01, so that
// "left" is the same arithmetic the licence file uses.
function dayNumber(moment) {
  const value = moment instanceof Date ? moment.getTime() : Date.parse(moment);
  if (!Number.isFinite(value)) return null;
  return Math.floor(value / DAY_MS);
}

/* What to show:
     { state: 'lifetime' }                      never ends
     { state: 'expired', moment }               it has ended
     { state: 'running', days, moment }         1, 2, ... days left
     { state: 'running', minutes, moment }      a licence ending at a time
   `moment` is the ISO moment it ends, '' for a lifetime licence.
   `state.found` false (a machine without a licence) gives { state: 'none' }. */
function countdown(info, now = new Date()) {
  if (!info || !info.found) return { state: 'none' };
  const moment = info.expiresAt || '';
  if (!info.days) return { state: 'lifetime', moment };
  const ended = moment ? Date.parse(moment) : 0;
  if (ended && now.getTime() >= ended) return { state: 'expired', moment };
  // A licence that ends at a time: show minutes, not days, or a 10-minute key
  // would say "1 day left" and then stop working ten minutes later.
  const withTime = info.minutes !== null && info.minutes !== undefined && moment;
  if (withTime) {
    const left = Math.max(0, Math.ceil((ended - now.getTime()) / MINUTE_MS));
    return { state: 'running', minutes: left, moment, today: dayNumber(now) === dayNumber(moment) };
  }
  // Whole days, counting today: a 10-Day key shows "10 days left" on the day it
  // is installed, "9 days left" the next day, "1 day left" on the last day, and
  // the licence is gone the day after. The last valid day comes from the
  // licence; falling back to the end moment keeps an older file working.
  const total = Number(info.days) || 0;
  const today = dayNumber(now);
  const lastDay = info.expiresOn ? dayNumber(`${info.expiresOn}T00:00:00Z`) : (moment ? dayNumber(moment) - 1 : today);
  const left = Math.max(0, lastDay - today + 1);
  // `endsOn` is the last valid day, the date the licence file prints; the
  // moment it ends is midnight after it, which is not what a customer reads.
  return { state: 'running', days: left, moment, endsOn: info.expiresOn || '', total, today: left === 1 };
}

// The sentence under the number, and the label of the number itself. Kept here
// so the page has no wording of its own to drift.
function countdownText(countdownState, t) {
  if (!countdownState || countdownState.state === 'none') return { value: '—', label: '', hint: '' };
  if (countdownState.state === 'lifetime') {
    return { value: t('licenseLifetime'), label: '', hint: t('licenceNeverExpires') };
  }
  if (countdownState.state === 'expired') {
    return { value: t('licenceExpiredShort'), label: '', hint: t('licenceExpiredHint') };
  }
  if (countdownState.minutes !== undefined) {
    const value = countdownState.minutes >= 60
      ? `${Math.floor(countdownState.minutes / 60)} ${t('hoursLeft')}`
      : `${countdownState.minutes} ${t('minutesLeft')}`;
    const at = String(countdownState.moment).replace('T', ' ').replace('.000Z', ' UTC').replace(/Z$/, ' UTC');
    return { value, label: t('licenceTimeLeft'), hint: `${t('licenceExpiresOn')} ${at}` };
  }
  const value = countdownState.days === 1 ? t('dayLeft') : `${countdownState.days} ${t('daysLeft')}`;
  const when = countdownState.today ? t('licenceExpiresToday') : `${t('licenceExpiresOnText')} ${countdownState.endsOn || String(countdownState.moment || '').slice(0, 10)}`;
  return { value, label: t('licenceDaysLeft'), hint: `${t('licenceKeyExpires')} ${when}` };
}

export { countdown, countdownText, dayNumber };
