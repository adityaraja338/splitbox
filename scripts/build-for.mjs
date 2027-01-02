// Runs before every deploy. firebase sets GCLOUD_PROJECT to the project being deployed to: the live one gets the
// normal build, any other the staging build (.env.staging), so the two can't be mixed up.
import { execFileSync } from 'node:child_process';

const project = process.env.GCLOUD_PROJECT;
if (!project) {
  console.error('✖ No Firebase project given. Use npm run deploy or npm run deploy:staging.');
  process.exit(1);
}
// Not through npx: Windows can't start that from here
execFileSync(process.execPath, ['node_modules/vite/bin/vite.js', 'build', '--mode', project === 'splitter-61a04' ? 'production' : 'staging'], { stdio: 'inherit' });
