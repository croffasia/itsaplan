import assert from 'node:assert/strict';
import { it } from 'node:test';
import { copyProjectName, PROJECT_NAME_MAX } from './projectName';

const after = (name: string) => `${name} copy`;
const before = (name: string) => `Copia de ${name}`;

it('keeps a name that fits with the word for a copy', () => {
  assert.equal(copyProjectName('Marketing', after), 'Marketing copy');
  assert.equal(copyProjectName('x'.repeat(55), after), `${'x'.repeat(55)} copy`);
});

it('shortens only the name when the copy would be too long', () => {
  for (const label of [after, before]) {
    const name = copyProjectName('x'.repeat(200), label);
    assert.equal(name.length, PROJECT_NAME_MAX);
    assert.equal(name, label(`${'x'.repeat(PROJECT_NAME_MAX - label('…').length)}…`));
  }
});

it('leaves no half of an emoji and no space before the cut', () => {
  assert.equal(copyProjectName(`${'x'.repeat(53)}🚀🚀🚀`, after), `${'x'.repeat(53)}… copy`);
  assert.equal(copyProjectName(`${'x'.repeat(53)} long tail`, after), `${'x'.repeat(53)}… copy`);
});
