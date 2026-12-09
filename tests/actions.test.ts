// MM-7h Т1 (Л6): ядро дій з повідомленням. Запуск: node --experimental-strip-types tests/actions.test.ts
import {
  actionError, allReactors, applyMention, canReact, codeText, mentionCandidates, mentionQuery, parseReactionUsers, copyText, editText, messageActions,
  REACTIONS, replyPreview, restoreMentions, toggleReaction, wireBody,
} from '../src/messenger/actionsCore.ts';
import type { Message } from '../src/messenger/threadCore.ts';

let pass = 0;
let fail = 0;
function check(name: string, ok: boolean): void {
  if (ok) pass++;
  else { fail++; console.log('FAIL: ' + name); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const M = (p: Partial<Message> = {}): Message => ({
  id: 1, conversation_id: 7, author: { user_id: 2, name: 'Олена', is_me: false, avatar_url: null },
  body: 'Привіт', deleted: false, edited: false, created_at: '2026-12-09T10:00:00Z',
  reactions: [], mentions: {}, attachments: [], ...p,
});
const ME = { user_id: 1, name: 'Я', is_me: true, avatar_url: null };
const FWD = '↪ Переслано · Іван · 01.12.2026 10:00\nтекст пересланого';

// REACTIONS
check('REACTIONS — рівно 6', REACTIONS.length === 6);
check('REACTIONS[1] — ❤️ з FE0F (2764 FE0F)', REACTIONS[1] === String.fromCharCode(0x2764, 0xfe0f));
check('REACTIONS — 👍 перший, 😢 останній', REACTIONS[0] === '👍' && REACTIONS[5] === '😢');

// messageActions
check('своє з текстом → reply, copy, forward, edit, delete', eq(messageActions(M({ author: ME })), ['reply', 'copy', 'forward', 'edit', 'delete']));
check('чуже → reply, copy, forward, unread', eq(messageActions(M()), ['reply', 'copy', 'forward', 'unread']));
check('своє переслане → без edit', eq(messageActions(M({ author: ME, body: FWD })), ['reply', 'copy', 'forward', 'delete']));
const FILE = { id: 9, mime_type: 'application/pdf', original_filename: 'звіт.pdf', byte_size: 1000 };
check('лише файл (своє) → без copy і edit', eq(messageActions(M({ author: ME, body: '', attachments: [FILE] })), ['reply', 'forward', 'delete']));
check('лише файл (чуже, body null) → reply, unread', eq(messageActions(M({ body: null, attachments: [FILE] })), ['reply', 'forward', 'unread']));
check('з блоком коду → copyCode', eq(messageActions(M({ body: 'дивись\n```\nx = 1\n```' })), ['reply', 'copy', 'copyCode', 'forward', 'unread']));
check('системне → []', eq(messageActions(M({ system_event: 'member_added' })), []));
check('видалене → []', eq(messageActions(M({ author: ME, deleted: true, body: null })), []));
// MM-7h5 (Л4): переслати
const fw = (m: Message) => messageActions(m).includes('forward');
check('forward: чуже з текстом → є', fw(M()));
check('forward: своє → є', fw(M({ author: ME })));
check('forward: лише файл → є', fw(M({ body: null, attachments: [FILE] })));
check('forward: видалене (з текстом) → немає', !fw(M({ deleted: true })));
check('forward: службове → немає', !fw(M({ system_event: 'member_added' })));
check('forward: порожнє без файлів → немає', !fw(M({ body: '  ' })));
check('forward: стоїть після copyCode', eq(messageActions(M({ body: '```\nx\n```' })).slice(1, 4), ['copy', 'copyCode', 'forward']));
check('canReact: живе — так', canReact(M()) === true);
check('canReact: системне — ні', canReact(M({ system_event: 'x' })) === false);
check('canReact: видалене — ні', canReact(M({ deleted: true, body: null })) === false);

// copyText / codeText
check('copyText: згадки іменами', copyText(M({ body: 'Привіт, @[id:5]!', mentions: { 5: 'Іван' } })) === 'Привіт, @Іван!');
check('copyText: код у рядку без лапок', copyText(M({ body: 'запусти `npm ci` тут' })) === 'запусти npm ci тут');
check('copyText: блок коду без лапок', copyText(M({ body: 'до\n```\nx = 1\n```\nпісля' })) === 'до\nx = 1\nпісля');
check('copyText: переслане — без заголовка', copyText(M({ body: FWD })) === 'текст пересланого');
check('copyText: пробіли по краях обрізано', copyText(M({ body: '  текст  \n' })) === 'текст');
check('copyText: токенів @[id:N] немає', !copyText(M({ body: '@[id:5] і @[id:6]', mentions: { 5: 'А', 6: 'Б' } })).includes('@[id:'));
check('codeText: два блоки через порожній рядок', codeText(M({ body: '```\na\n```\nміж\n```\nb\n```' })) === 'a\n\nb');
check('codeText: без коду — порожньо', codeText(M({ body: 'просто `inline`' })) === '');

// restoreMentions / editText
check('restoreMentions: одне ім\'я', restoreMentions('Привіт, @Іван!', { 5: 'Іван' }) === 'Привіт, @[id:5]!');
check('restoreMentions: «Іван» і «Іван Петренко» — обидва правильні',
  restoreMentions('@Іван Петренко і @Іван', { 5: 'Іван', 6: 'Іван Петренко' }) === '@[id:6] і @[id:5]');
check('restoreMentions: ім\'я з . і (', restoreMentions('@О.П. (бух) ок', { 3: 'О.П. (бух)' }) === '@[id:3] ок');
check('restoreMentions: без згадок — без змін', restoreMentions('просто текст', {}) === 'просто текст');
check('restoreMentions: ім\'я, якого в тексті немає, — нічого', restoreMentions('текст', { 5: 'Іван' }) === 'текст');
const MM = M({ author: ME, body: '@[id:6] і @[id:5], глянь', mentions: { 5: 'Іван', 6: 'Іван Петренко' } });
check('editText: згадки іменами', editText(MM) === '@Іван Петренко і @Іван, глянь');
check('коло restoreMentions(editText(m)) === body', restoreMentions(editText(MM), MM.mentions) === MM.body);

// replyPreview
check('replyPreview: своє → «Ти»', replyPreview(M({ author: ME })).author === 'Ти');
check('replyPreview: чуже → ім\'я', eq(replyPreview(M()), { author: 'Олена', text: 'Привіт' }));
check('replyPreview: без імені → «Невідомий»', replyPreview(M({ author: { user_id: 2, name: null, is_me: false, avatar_url: null } })).author === 'Невідомий');
const LONG = 'а'.repeat(150);
check('replyPreview: довгий → 100 знаків і «…»', replyPreview(M({ body: LONG })).text === 'а'.repeat(100) + '…');
check('replyPreview: перший непорожній рядок', replyPreview(M({ body: '\n\n  другий \nтретій' })).text === 'другий');
const PHOTO = { id: 10, mime_type: 'image/jpeg', original_filename: 'a.jpg', byte_size: 1000 };
const VIDEO = { id: 11, mime_type: 'video/mp4', original_filename: 'v.mp4', byte_size: 1000 };
check('replyPreview: фото → «Фото»', replyPreview(M({ body: '', attachments: [PHOTO] })).text === 'Фото');
check('replyPreview: відео → «Відео»', replyPreview(M({ body: null, attachments: [VIDEO] })).text === 'Відео');
check('replyPreview: файл → назва', replyPreview(M({ body: '', attachments: [FILE] })).text === 'звіт.pdf');
check('replyPreview: нічого → «Повідомлення»', replyPreview(M({ body: '' })).text === 'Повідомлення');

// toggleReaction
const R = M({ reactions: [{ glyph: '👍', count: 2, mine: false }, { glyph: '😂', count: 1, mine: true }, { glyph: '🎉', count: 3, mine: true }] });
const snapshot = JSON.stringify(R);
check('toggle: нова — в кінці', eq(toggleReaction(M(), '❤️').reactions, [{ glyph: '❤️', count: 1, mine: true }]));
check('toggle: наявна чужа → count + 1, mine', eq(toggleReaction(R, '👍').reactions[0], { glyph: '👍', count: 3, mine: true }));
check('toggle: зняти свою з count 1 → пігулки немає', eq(toggleReaction(R, '😂').reactions.map((r) => r.glyph), ['👍', '🎉']));
check('toggle: зняти свою з count 3 → 2', eq(toggleReaction(R, '🎉').reactions[2], { glyph: '🎉', count: 2, mine: false }));
check('toggle: порядок інших не змінено', eq(toggleReaction(R, '❤️').reactions.map((r) => r.glyph), ['👍', '😂', '🎉', '❤️']));
check('toggle: вхід не змінено', JSON.stringify(R) === snapshot);

// actionError
check('actionError: текст сервера', actionError('edit', 'forbidden', 'Не можна') === 'Не можна');
check('actionError: network', actionError('react', 'network', null) === "Немає зв'язку.");
check('actionError: edit', actionError('edit', 'x', null) === 'Не вдалося змінити повідомлення.');
check('actionError: delete', actionError('delete', 'x', null) === 'Не вдалося видалити повідомлення.');
check('actionError: react', actionError('react', 'x', null) === 'Не вдалося поставити реакцію.');
check('actionError: unread', actionError('unread', 'x', null) === 'Не вдалося позначити непрочитаним.');

// MM-7h5 (Л6): хто поставив реакцію
check('parseReactionUsers: повний рядок', eq(parseReactionUsers({ users: [{ userId: 5, name: 'Олена', avatar_url: '/a.png' }] }),
  [{ userId: 5, name: 'Олена', avatar_url: '/a.png' }]));
check('parseReactionUsers: userId null (Telegram)', eq(parseReactionUsers({ users: [{ userId: null, name: 'Клієнт', avatar_url: null }] }),
  [{ userId: null, name: 'Клієнт', avatar_url: null }]));
check("parseReactionUsers: userId '5' / 0 → null", eq(parseReactionUsers({ users: [{ userId: '5', name: 'А' }, { userId: 0, name: 'Б' }] })?.map((u) => u.userId), [null, null]));
check('parseReactionUsers: без name — пропущено', eq(parseReactionUsers({ users: [{ userId: 1 }, null, { userId: 2, name: 'Іван' }] })?.map((u) => u.userId), [2]));
check('parseReactionUsers: кривий корінь → null', parseReactionUsers([]) === null && parseReactionUsers({ users: 'x' }) === null && parseReactionUsers(null) === null);
check('parseReactionUsers: порожній список → []', eq(parseReactionUsers({ users: [] }), []));
const RU = (userId: number, name: string) => ({ userId, name, avatar_url: null });
const BY = new Map([['\u{1F44D}', [RU(1, 'Олена'), RU(2, 'Іван')]], ['\u2764\uFE0F', [RU(2, 'Іван')]]]);
check('allReactors: порядок гліфів повідомлення', eq(allReactors(BY, ['\u2764\uFE0F', '\u{1F44D}']).map((x) => x.user.userId), [2, 1, 2]));
check('allReactors: у гліфі — порядок сервера', eq(allReactors(BY, ['\u{1F44D}']).map((x) => x.user.name), ['Олена', 'Іван']));
check('allReactors: людина з двома реакціями — двома рядками', allReactors(BY, ['\u{1F44D}', '\u2764\uFE0F']).filter((x) => x.user.userId === 2).length === 2);
check('allReactors: гліф без даних — пропущено', eq(allReactors(BY, ['\u{1F602}']), []));
check('allReactors: порожня мапа → []', eq(allReactors(new Map(), ['\u{1F44D}']), []));

// MM-7h7 (Л6): згадки в полі вводу.
{
  check('mentionQuery: «@» → q порожній', eq(mentionQuery('@', 1), { start: 0, q: '' }));
  check('mentionQuery: «привіт @Ів» → Ів', eq(mentionQuery('привіт @Ів', 10), { start: 7, q: 'Ів' }));
  check('mentionQuery: «a@b» → null', mentionQuery('a@b', 3) === null);
  check('mentionQuery: «@Іван Петренко» з кареткою після пробілу → null', mentionQuery('@Іван Петренко', 6) === null);
  check('mentionQuery: 40 знаків — ще так', mentionQuery('@' + 'а'.repeat(40), 41)?.q.length === 40);
  check('mentionQuery: 41 знак → null', mentionQuery('@' + 'а'.repeat(41), 42) === null);
  check('mentionQuery: перенос перед «@»', eq(mentionQuery('рядок\n@Ол', 9), { start: 6, q: 'Ол' }));
  check('mentionQuery: каретка до «@» → null', mentionQuery('ок @Ів', 2) === null);
  check('mentionQuery: текст після каретки не важить', eq(mentionQuery('@Ів далі', 3), { start: 0, q: 'Ів' }));

  const P = (user_id: number, name: string, p: { is_me?: boolean; is_sofi?: boolean } = {}) =>
    ({ user_id, name, position: null, avatar_url: null, is_external: false, is_sofi: p.is_sofi ?? false, is_me: p.is_me ?? false });
  const people = [P(1, 'Я Сам', { is_me: true }), P(2, 'Іван Петренко'), P(3, 'Софі', { is_sofi: true }), P(4, 'Олена Іваненко'), P(5, 'Петро')];
  const names = (x: { name: string }[]) => x.map((c) => c.name);
  check('mentionCandidates: без себе й без Софі-учасника', eq(names(mentionCandidates(people, '', false)), ['Іван Петренко', 'Олена Іваненко', 'Петро']));
  check('mentionCandidates: без регістру, входження', eq(names(mentionCandidates(people, 'ІВА', false)), ['Іван Петренко', 'Олена Іваненко']));
  check('mentionCandidates: insert «@Ім\'я »', mentionCandidates(people, 'пет', false)[0]?.insert === '@Іван Петренко ');
  check('mentionCandidates: id учасника', mentionCandidates(people, 'петро', false)[0]?.id === 5);
  const so = mentionCandidates(people, 'со', true);
  check('mentionCandidates: sofi + «со» → Софі першою', so[0]?.name === 'Софі' && so[0]?.id === null && so[0]?.insert === '@Софі ');
  check('mentionCandidates: sofi + «so» → Софі', mentionCandidates(people, 'so', true)[0]?.name === 'Софі');
  check('mentionCandidates: sofi + «ів» → без Софі', !names(mentionCandidates(people, 'ів', true)).includes('Софі'));
  check('mentionCandidates: sofi + порожній → Софі першою', mentionCandidates(people, '', true)[0]?.name === 'Софі');
  check('mentionCandidates: без sofi — Софі немає', !names(mentionCandidates(people, 'со', false)).includes('Софі'));
  const many = Array.from({ length: 30 }, (_, i) => P(100 + i, 'Людина ' + i));
  check('mentionCandidates: ліміт 20', mentionCandidates(many, '', false).length === 20);
  check('mentionCandidates: ліміт 20 разом із Софі', mentionCandidates(many, '', true).length === 20);
  check('mentionCandidates: порядок сервера', mentionCandidates(many, '', false)[0]?.id === 100);

  const r = applyMention('привіт @Ів', { start: 7, q: 'Ів' }, 10, '@Іван Петренко ');
  check('applyMention: текст', r.text === 'привіт @Іван Петренко ');
  check('applyMention: каретка після вставки', r.caret === 'привіт @Іван Петренко '.length);
  const r2 = applyMention('@Ів, як справи', { start: 0, q: 'Ів' }, 3, '@Іван ');
  check('applyMention: текст після каретки лишається', r2.text === '@Іван , як справи' && r2.caret === 6);

  check('wireBody: обране → маркер', wireBody('@Іван Петренко привіт', { 2: 'Іван Петренко' }) === '@[id:2] привіт');
  check('wireBody: ручне «@Ім\'я» без вибору → текст', wireBody('@Олена привіт', {}) === '@Олена привіт');
  check('wireBody: ручне поруч з обраним — лише обране', wireBody('@Іван і @Олена', { 2: 'Іван' }) === '@[id:2] і @Олена');
  check('wireBody: довше ім\'я першим', wireBody('@Іван Петренко і @Іван', { 2: 'Іван Петренко', 7: 'Іван' }) === '@[id:2] і @[id:7]');
  check('wireBody: «@Софі» без id → текст', wireBody('@Софі допоможи', {}) === '@Софі допоможи');
}

console.log(`${pass} PASS / ${fail} FAIL`);
if (fail) (globalThis as unknown as { process: { exitCode: number } }).process.exitCode = 1;
