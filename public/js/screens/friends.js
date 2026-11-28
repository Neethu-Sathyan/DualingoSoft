import { h, mount } from '../dom.js';
import { GET, POST } from '../api.js';
import { nav, refreshStatus } from '../state.js';
import { Button, Avatar, Banner, Spinner, toast } from '../components.js';
import { Layout } from '../layout.js';

/** Friends tab: invite link, Friend Streaks, leaderboard, Hall of Fame. */
export function FriendsScreen() {
  const body = h('div', {}, Spinner());
  const load = () => Promise.all([GET('/api/friends'), GET('/api/leaderboard')]).then(([f, pub]) => draw(f, pub)).catch((e) => mount(body, h('p', { class: 'error-text' }, e.message)));

  function draw(f, pub) {
    const link = `${location.origin}/#/invite/${f.inviteCode}`;
    const linkInput = h('input', { class: 'input mono', value: link, readonly: true, onFocus: (e) => e.target.select() });
    const codeInput = h('input', { class: 'input mono', placeholder: 'Friend code, e.g. 3FA9C21B', maxlength: 8, style: { textTransform: 'uppercase' } });
    const err = h('div', { class: 'error-text' });

    mount(body, 
      h('h1', {}, 'Friends'),
      f.nudges.map((n) => Banner('friend', '🤝', h('span', {}, h('b', {}, `${n.name} just finished! `), `Don't break your streak with ${n.name}.`), h('button', { class: 'btn small blue', onClick: () => nav('/learn') }, 'Go'))),

      h('div', { class: 'card' },
        h('h3', {}, 'Invite a friend 🎁'),
        h('p', { class: 'muted' }, 'Start a Friend Streak. You both keep it alive by finishing a lesson each day. You earn a Streak Freeze for every friend who joins!'),
        h('div', { class: 'invite-box' }, linkInput,
          h('button', { class: 'btn small blue', onClick: async () => {
            try {
              if (navigator.share) await navigator.share({ title: 'DualigoSoft', text: 'Learn to code with me on DualigoSoft! Keep a Friend Streak with me 🔥', url: link });
              else { await navigator.clipboard.writeText(link); toast('Link copied!', 'Send it to a friend.', '📋'); }
            } catch { linkInput.select(); }
          } }, navigator.share ? 'Share' : 'Copy'))),

      h('div', { class: 'card' },
        h('h3', {}, 'Have a friend code?'),
        h('div', { class: 'invite-box' }, codeInput, h('button', { class: 'btn small', onClick: async () => {
          err.textContent = '';
          try {
            const r = await POST('/api/friends/accept', { code: codeInput.value });
            toast(r.created ? `You and ${r.friend.name} are friends!` : `Already friends with ${r.friend.name}`, 'Friend Streak started 🔥', '🤝');
            load(); refreshStatus().catch(() => {});
          } catch (e) { err.textContent = e.message; }
        } }, 'Add')), err),

      h('div', { class: 'section-title' }, 'Friend Streaks'),
      f.friends.length ? h('div', { class: 'card' }, f.friends.map((fr) => h('div', { class: 'lb-row' },
        Avatar(fr.name),
        h('div', { class: 'grow' }, h('b', {}, fr.name), h('div', { class: 'muted', style: { fontSize: '13px' } },
          fr.doneToday ? '✅ Done today' : '⏳ Not done yet', ' · ', `🔥 ${fr.streak} own streak`)),
        h('div', { class: 'center' }, h('div', { style: { fontSize: '22px', fontWeight: 900, color: fr.friendStreak ? 'var(--purple)' : 'var(--muted)' } }, `🤝 ${fr.friendStreak}`), h('div', { class: 'muted', style: { fontSize: '11px', fontWeight: 800 } }, 'TOGETHER')))))
        : h('div', { class: 'card center' }, h('div', { style: { fontSize: '48px' } }, '👯'), h('p', { class: 'muted' }, 'No friends yet. Share your link to start your first Friend Streak!')),

      h('div', { class: 'section-title' }, 'Leaderboard', h('button', { class: 'link-btn', style: { float: 'right', padding: 0, fontSize: '12px' }, onClick: () => nav('/leaderboard') }, 'All rankings ›')),
      h('div', { class: 'card' }, f.leaderboard.map((p, i) => h('div', { class: 'lb-row' + (p.me ? ' me' : '') },
        h('div', { class: 'rank' }, i < 3 ? ['🥇', '🥈', '🥉'][i] : String(i + 1)),
        Avatar(p.name),
        h('div', { class: 'grow' }, h('b', {}, p.me ? `${p.name} (you)` : p.name), h('div', { class: 'muted', style: { fontSize: '13px' } }, `${p.xp} XP`)),
        h('b', { style: { color: 'var(--orange)', fontSize: '18px' } }, `🔥 ${p.streak}`)))),

      h('div', { class: 'section-title' }, '🏆 Hall of Fame (100+ days)'),
      h('div', { class: 'card' }, pub.hallOfFame.length
        ? pub.hallOfFame.map((p, i) => h('div', { class: 'lb-row' }, h('div', { class: 'rank' }, String(i + 1)), Avatar(p.name, { frame: 'frame-diamond' }), h('b', { class: 'grow' }, p.name), h('b', {}, `🔥 ${p.longest}`)))
        : h('p', { class: 'muted center', style: { margin: 0 } }, 'No legends yet. Reach a 100-day streak to be the first!')));
  }
  load();
  return Layout('/friends', body);
}

/** Landing for invite links (#/invite/CODE). */
export async function acceptInviteRoute(code) {
  try {
    const r = await POST('/api/friends/accept', { code });
    toast(r.created ? `You and ${r.friend.name} are now friends!` : `You're already friends with ${r.friend.name}`, 'Friend Streak is on 🔥', '🤝', 5000);
  } catch (e) { toast('Invite problem', e.message, '⚠️'); }
  nav('/friends');
}
