// Plays the one-shot streak events the server sends: freeze used, repair needed,
// streak restored, milestone unlocked, welcome back, freezes earned...
import { h } from './dom.js';
import { FullScreen, Button, toast, StreakFlame, ProgressBar } from './components.js';

let nav = (p) => { location.hash = p; };
let markSeen = async () => {};
export function configureEvents(opts) { nav = opts.nav; markSeen = opts.markComebackSeen; }

const ORDER = ['welcome_back', 'freeze_granted', 'freeze_used', 'streak_broken', 'streak_restored', 'milestone', 'freeze_earned', 'coins_earned'];
let playing = Promise.resolve();

export function handleEvents(events, status) {
  const sorted = [...events].sort((a, b) => ORDER.indexOf(a.type) - ORDER.indexOf(b.type));
  playing = playing.then(async () => {
    for (const e of sorted) await play(e, status);
  });
  return playing;
}

async function play(e, s) {
  switch (e.type) {
    case 'welcome_back': return welcomeBack(s);
    case 'freeze_used': return freezeUsed(e);
    case 'streak_broken': if (!s.comeback?.active) nav('/repair'); return;
    case 'streak_restored': return restored(e);
    case 'milestone': return milestone(e.milestone);
    case 'freeze_earned':
      return toast('You earned a Streak Freeze! 🧊', e.reason === 'invite' ? 'Thanks for inviting a friend.' : 'Weekly goal complete. Amazing!', '🧊', 5000);
    case 'freeze_granted': return toast('Your weekly Streak Freeze arrived', `You now have ${e.freezes}. They protect you on busy days.`, '🧊', 5000);
    case 'coins_earned': return toast(`+${e.coins} coins`, 'Your freeze bank was full, so here are coins instead!', '🪙', 5000);
    default: return;
  }
}

export function freezeUsed(e) {
  const days = e.dates?.length || 1;
  return FullScreen((close) => [
    h('div', { class: 'hero-emoji spin-in' }, '🧊'),
    h('h1', { style: { color: 'var(--blue)' } }, 'Freeze Used!'),
    h('p', { style: { fontSize: '20px', fontWeight: 800 } }, 'Your streak is safe.'),
    h('p', { class: 'muted' }, days === 1 ? 'You missed a day, so a Streak Freeze covered it. Life happens!' : `${days} Streak Freezes covered the days you were away.`),
    h('p', { class: 'muted' }, `Freezes left: ${e.freezesLeft}`),
    h('div', { class: 'actions' }, Button('Keep my streak going', () => close(), 'blue')),
  ], { effect: 'snow' });
}

function restored(e) {
  return FullScreen((close) => [
    StreakFlame({ count: e.streak, animate: true }),
    h('h1', { class: 'spin-in', style: { color: 'var(--orange)' } }, 'Streak Restored!'),
    h('p', { style: { fontSize: '18px', fontWeight: 700 } }, `Your ${e.streak}-day streak is back and burning bright.`),
    h('p', { class: 'muted' }, e.method === 'free' ? 'You earned it back with 2 lessons today. That is real dedication!' : 'Coins well spent. Welcome back to the streak!'),
    h('div', { class: 'actions' }, Button('Continue', () => { close(); nav('/home'); }, 'orange')),
  ], { effect: 'confetti' });
}

export function milestone(m) {
  return FullScreen((close) => [
    h('div', { class: 'hero-emoji spin-in' }, m.emoji),
    h('div', { class: 'section-title' }, `${m.days}-day milestone`),
    h('h1', {}, `Welcome to the ${m.name}!`),
    h('p', { style: { fontSize: '18px', fontWeight: 700 } }, `You unlocked: ${m.reward}.`),
    h('p', { class: 'muted' }, m.id === 'hall_of_fame' ? 'Your name now shines on the public Hall of Fame.' : m.id === 'diamond_club' ? 'Try the new Crystal theme in Settings.' : 'Your profile now has a fire frame and the app icon turns golden.'),
    h('div', { class: 'actions' }, Button('Claim reward', () => { close(); }, 'gold')),
  ], { effect: 'confetti' });
}

function welcomeBack(s) {
  const c = s.comeback;
  markSeen();
  return FullScreen((close) => [
    h('div', { class: 'hero-emoji bounce' }, '👋'),
    h('h1', {}, 'Welcome back!'),
    c.waitingStreak > 0
      ? h('p', { style: { fontSize: '20px', fontWeight: 800, color: 'var(--orange)' } }, `Your ${c.waitingStreak}-day streak is waiting...`)
      : h('p', { style: { fontSize: '18px', fontWeight: 700 } }, 'We saved your spot. Every expert was once a beginner who came back.'),
    h('div', { class: 'card', style: { textAlign: 'left', marginTop: '16px' } },
      h('div', { class: 'row' }, h('span', { style: { fontSize: '34px' } }, '⚡'),
        h('div', {}, h('b', {}, 'Comeback Bonus: Double coins & XP'), h('div', { class: 'muted' }, 'Active for today only. Make it count!')))),
    c.nextMilestone && h('div', { class: 'card', style: { textAlign: 'left' } },
      h('b', {}, `You were ${c.daysAway} day${c.daysAway === 1 ? '' : 's'} away from ${c.nextMilestone.name} ${c.nextMilestone.emoji}`),
      h('div', { style: { marginTop: '10px' } }, ProgressBar(1 - c.daysAway / c.nextMilestone.days, 'var(--orange)'))),
    h('div', { class: 'actions' },
      c.waitingStreak > 0 && s.repair?.available
        ? [Button('Win my streak back', () => { close(); nav('/repair'); }, 'orange'), h('button', { class: 'link-btn', onClick: () => { close(); nav('/learn'); } }, 'Start fresh')]
        : Button("Let's go!", () => { close(); nav('/learn'); })),
  ], { effect: 'confetti' });
}
