import { copyFileSync, existsSync } from 'node:fs';
for (const name of ['index.html', 'styles.css'])
    if (existsSync(name))
        copyFileSync(name, `dist/${name}`);
