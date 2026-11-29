// Makes a random key for the Chat Stats page and copies it to the clipboard.
// It is not printed, so it cannot end up in a screenshot. Used by 3-add-stats-key.cmd.
const key = require('crypto').randomBytes(20).toString('hex');
try {
  require('child_process').execSync('clip', { input: key });
  console.log('   A new key was made and copied, ready to paste. It is not shown on screen on purpose.');
} catch (e) {
  console.log('   Could not copy it for you, so here it is. Select it with the mouse and press Enter to copy.');
  console.log('   Keep it out of chats and screenshots.');
  console.log('');
  console.log('   ' + key);
}
