const app = require('./app');
const reminders = require('./reminders');

const PORT = Number(process.env.PORT || 3000);
app.listen(PORT, () => {
  reminders.start();
  console.log(`🔥 DualigoSoft running at http://localhost:${PORT}`);
  if (process.env.DEV_TOOLS === '1') console.log('   Dev tools ON: time-travel panel is in Settings.');
});
