// MM-9d Т1 (Л2, Л14): чисте ядро правки завдання. Запуск: node --experimental-strip-types tests/taskEdit.test.ts
import {
  EDIT_FALLBACK, NO_LINK, TIME_SLOTS, WEEKDAYS, canSwipeDue, dayLabel, dueIso, dueParts, editError, filterByName, monthGrid, moveFingerprint,
  parseClients, parseMembers, parsePerms, parseSpaces, parseTagHints, patchBody, planFrom, quickDates, renameStem, saveLabel, splitExt,
} from '../src/tasks/taskEdit.ts';

let pass = 0;
let fail = 0;
function check(name: string, ok: boolean): void {
  if (ok) pass++;
  else { fail++; console.log('FAIL: ' + name); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// parsePerms — співробітник.
const ALL_STAFF = { can_edit: true, can_set_acceptor: true, can_transfer_author: true, can_leave_collaborator: true, can_delete: true };
const ps = parsePerms(ALL_STAFF, false);
check('співробітник can_edit: true — поля, люди, теги', ps.title && ps.due && ps.plan && ps.important && ps.acceptance && ps.client && ps.space && ps.tags
  && ps.assignee && ps.addCollaborator && ps.addWatcher && ps.removeOther);
check('співробітник: acceptor / transferAuthor / leaveCollaborator / delete — зі своїх прапорців',
  ps.acceptor && ps.transferAuthor && ps.leaveCollaborator && ps.delete);
const pn = parsePerms({ can_edit: false, can_set_acceptor: true }, false);
check('співробітник can_edit: false — поля й люди закрито', !pn.title && !pn.due && !pn.plan && !pn.important && !pn.acceptance && !pn.client
  && !pn.space && !pn.tags && !pn.assignee && !pn.addCollaborator && !pn.addWatcher && !pn.removeOther);
check('співробітник can_edit: false — acceptor окремо (can_set_acceptor)', pn.acceptor && !pn.delete && !pn.transferAuthor);
check('співробітник: can_edit не true (рядок) — false', !parsePerms({ can_edit: 'true' }, false).title);
const pe0 = parsePerms({}, false);
// MM-9e (Л5): «Історія» співробітнику — завжди; решта без прапорців — false.
check('відсутні прапорці — усе false (крім history 9e)', Object.entries(pe0).every(([k, v]) => v === (k === 'history')));
check('не об\'єкт — усе false', Object.values(parsePerms(null, true)).every((v) => v === false));

// parsePerms — зовнішній: «чужі» прапорці співробітника в даних не відкривають закритого.
const EXT_ALL = {
  ...ALL_STAFF, can_edit_due: true, can_edit_important: true, can_edit_checklist: true, can_change_assignee: true, can_checklist: true,
  can_tick: true, can_add_watcher: true,
};
const pe = parsePerms(EXT_ALL, true);
check('зовнішній: acceptor / tags / client / space — false', !pe.acceptor && !pe.tags && !pe.client && !pe.space);
check('зовнішній: transferAuthor / leaveCollaborator / addCollaborator — false', !pe.transferAuthor && !pe.leaveCollaborator && !pe.addCollaborator);
check('зовнішній: plan / acceptance / removeOther — false', !pe.plan && !pe.acceptance && !pe.removeOther);
check('зовнішній: title = can_edit, due = can_edit_due, important = can_edit_important', pe.title && pe.due && pe.important);
check('зовнішній: assignee = can_change_assignee, addWatcher = can_add_watcher, delete = can_delete', pe.assignee && pe.addWatcher && pe.delete);
const pe2 = parsePerms({ can_edit: true }, true);
check('зовнішній: can_edit не дає терміну й відповідального', pe2.title && !pe2.due && !pe2.assignee && !pe2.important);
check('зовнішній: лише can_set_acceptor — нічого', Object.values(parsePerms({ can_set_acceptor: true }, true)).every((v) => v === false));

// dueIso — з поясом пристрою (підставний getTimezoneOffset).
const d12 = new Date(2026, 11, 12);
check('dueIso +02:00', dueIso(d12, { h: 18, m: 0 }, () => -120) === '2026-12-12T18:00:00+02:00');
check('dueIso +03:00', dueIso(d12, { h: 9, m: 30 }, () => -180) === '2026-12-12T09:30:00+03:00');
check('dueIso −05:00', dueIso(d12, { h: 9, m: 30 }, () => 300) === '2026-12-12T09:30:00-05:00');
check('dueIso +05:30', dueIso(d12, { h: 9, m: 30 }, () => -330) === '2026-12-12T09:30:00+05:30');
check('dueIso: без часу — 23:59', dueIso(d12, null, () => -120) === '2026-12-12T23:59:00+02:00');
check('dueIso: пояс завжди є', /[+-]\d\d:\d\d$/.test(dueIso(d12, null)));
check('dueIso: та сама мить, що місцевий час', new Date(dueIso(d12, { h: 18, m: 0 })).getTime() === new Date(2026, 11, 12, 18, 0).getTime());

// dueParts — наперед вибрані день і час; 23:59 — «Без часу».
const dp = dueParts(new Date(2026, 11, 12, 18, 0).toISOString());
check('dueParts: день і час', dp !== null && dp.date.getDate() === 12 && eq(dp.time, { h: 18, m: 0 }));
check('dueParts: 23:59 — без часу', dueParts(new Date(2026, 11, 12, 23, 59).toISOString())?.time === null);
check('dueParts: null і сміття — null', dueParts(null) === null && dueParts('x') === null);

// quickDates.
const keys = (now: Date) => quickDates(now).map((q) => q.key + ':' + q.date.getDate());
// 10.12.2026 — четвер (1.12.2026 — вівторок; ескіз 4 малював середу — РОЗБІЖНОСТІ MM-9d).
check('quickDates у четвер 10.12', eq(keys(new Date(2026, 11, 10, 15)), ['today:10', 'tomorrow:11', 'monday:14', 'week:17']));
check('quickDates у неділю — «наступного понеділка» завтра', eq(keys(new Date(2026, 11, 13, 9)), ['today:13', 'tomorrow:14', 'monday:14', 'week:20']));
check('quickDates у понеділок — +7', eq(keys(new Date(2026, 11, 14, 9)), ['today:14', 'tomorrow:15', 'monday:21', 'week:21']));
check('quickDates: початок дня', quickDates(new Date(2026, 11, 10, 15, 40)).every((q) => q.date.getHours() === 0 && q.date.getMinutes() === 0));
check('quickDates: через місяць', quickDates(new Date(2026, 11, 29)).map((q) => q.date.getMonth()).join() === '11,11,0,0');

// monthGrid — тижні з понеділка.
const dec = monthGrid(2026, 11);
check('грудень 2026 — з вівторка', eq(dec[0], [null, 1, 2, 3, 4, 5, 6]));
check('грудень 2026 — 5 тижнів, 31 день', dec.length === 5 && dec.flat().filter((x) => x !== null).length === 31);
check('грудень 2026 — останній тиждень', eq(dec[4], [28, 29, 30, 31, null, null, null]));
check('лютий 2027 — з понеділка, 4 тижні', monthGrid(2027, 1).length === 4 && monthGrid(2027, 1)[0][0] === 1);
check('листопад 2026 — з неділі (6 нулів)', eq(monthGrid(2026, 10)[0], [null, null, null, null, null, null, 1]));
check('WEEKDAYS — з понеділка', eq(WEEKDAYS, ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Нд']));

// dayLabel / saveLabel — як ескіз 4.
check('dayLabel «ср, 9 груд»', dayLabel(new Date(2026, 11, 9)) === 'ср, 9 груд');
check('dayLabel «пн, 14 груд»', dayLabel(new Date(2026, 11, 14)) === 'пн, 14 груд');
check('dayLabel «нд, 3 січ»', dayLabel(new Date(2027, 0, 3)) === 'нд, 3 січ');
const d11 = new Date(2026, 11, 11);
check('saveLabel з часом', saveLabel(d11, { h: 18, m: 0 }) === 'пт, 11 груд, 18:00');
check('saveLabel без часу', saveLabel(d11, null) === 'пт, 11 груд');
check('saveLabel 09:05', saveLabel(d11, { h: 9, m: 5 }) === 'пт, 11 груд, 09:05');

// TIME_SLOTS.
check('TIME_SLOTS: 48', TIME_SLOTS.length === 48);
check('TIME_SLOTS: перший 00:00, останній 23:30', eq(TIME_SLOTS[0], { h: 0, m: 0 }) && eq(TIME_SLOTS[47], { h: 23, m: 30 }));
check('TIME_SLOTS: 18:00 є', TIME_SLOTS.some((s) => s.h === 18 && s.m === 0));

// planFrom.
check('planFrom 2 год 30 хв', planFrom('2', '30') === 150);
check('planFrom лише години', planFrom('3', '') === 180);
check('planFrom лише хвилини', planFrom('', '45') === 45);
check('planFrom 90 хв', planFrom('', '90') === 90);
check('planFrom 0 і 0 — null', planFrom('0', '0') === null && planFrom('', '') === null);
check('planFrom сміття — null', planFrom('2a', '') === null && planFrom('-1', '') === null && planFrom('1.5', '') === null);
check('planFrom числа', planFrom(1, 15) === 75 && planFrom(-1, 0) === null && planFrom(Number.NaN, 0) === null);

// patchBody — рівно один ключ; null — лишається null.
check('patchBody: один ключ', eq(patchBody('due_at', '2026-12-12T18:00:00+02:00'), { due_at: '2026-12-12T18:00:00+02:00' }));
check('patchBody: null', eq(patchBody('client_id', null), { client_id: null }) && Object.keys(patchBody('space_id', null)).length === 1);
check('patchBody: булеве', eq(patchBody('is_important', true), { is_important: true }));

// editError — кожен код Л13.
const L13: [string, string][] = [
  ['forbidden', 'Немає права на цю зміну.'], ['bad_title', 'Назва — від 1 до 500 знаків.'],
  ['bad_mention', 'У назві можна згадувати лише людей, з якими ти працюєш.'], ['bad_due_at', 'Не вдалося розібрати термін.'],
  ['bad_planned_minutes', 'План — ціле число хвилин, більше нуля.'], ['bad_tag', 'Тег — від 1 до 50 знаків.'],
  ['client_not_allowed', 'Цей клієнт не підходить для простору завдання.'], ['space_archived', 'Простір в архіві.'],
  ['acceptance_locked', 'Завдання на прийнятті — прийняття зараз не змінити.'], ['assignee_inactive', 'Ця людина неактивна.'],
  ['acceptor_inactive', 'Ця людина неактивна.'], ['external_not_member', 'Людина не учасник простору завдання.'],
  ['role_not_removable', 'Цю роль так не прибрати.'], ['author_not_staff', 'Постановником може бути лише співробітник.'],
  ['has_children', 'Спершу видали чи перенеси підзавдання.'], ['work_item_not_new', 'Це можна лише в новому завданні.'],
  ['others_wrote', 'В обговоренні вже писали — видалити не можна.'], ['concurrent_update', 'Завдання щойно змінили — картку оновлено.'],
  ['not_found', 'Завдання не знайдено або тобі його не видно.'],
];
for (const [code, text] of L13) check(`editError ${code}`, editError(code, 409, null) === text);
check('editError client_service_stopped — message сервера', editError('client_service_stopped', 422, { message: 'Обслуговування зупинено 01.12' }) === 'Обслуговування зупинено 01.12');
check('editError client_service_stopped — без message', editError('client_service_stopped', 422, null) === 'Обслуговування клієнта зупинено.');
check('editError 403 без коду — forbidden', editError('http_403', 403) === 'Немає права на цю зміну.');
check('editError мережа', editError('network', 0) === NO_LINK && NO_LINK === "Немає зв'язку з Медіорою.");
check('editError галузевий 409 — загальний', editError('budget_changed', 409) === EDIT_FALLBACK && editError('agreed_hours_locked', 409) === EDIT_FALLBACK);
check('editError загальний текст', EDIT_FALLBACK === 'Не вдалося зберегти. Спробуй ще раз.');

// canSwipeDue.
const R = (a: string | null, au: string | null) => ({
  assignee: a ? { id: a, name: 'A', avatar_url: null } : null, author: au ? { id: au, name: 'B', avatar_url: null } : null,
});
check('canSwipeDue: співробітник-відповідальний', canSwipeDue(R('5', '1'), '5', false));
check('canSwipeDue: співробітник-постановник', canSwipeDue(R('5', '1'), '1', false));
check('canSwipeDue: співробітник-сторонній — ні', !canSwipeDue(R('5', '1'), '9', false));
check('canSwipeDue: зовнішній-відповідальний', canSwipeDue(R('5', '1'), '5', true));
check('canSwipeDue: зовнішній-постановник — ні', !canSwipeDue(R('5', '1'), '1', true));
check('canSwipeDue: без meId — ні', !canSwipeDue(R('5', '1'), null, false));

// Довідники.
const sp = parseSpaces({ spaces: [{ id: 1, name: 'Бухгалтерія', acceptance_mode: 'always' }, { id: 2, name: 'Архів', is_archived: true }, { id: 3 }, { id: 1, name: 'Дубль' }] });
check('parseSpaces: архівні й без назви — геть, без дублів', eq(sp, [{
  id: '1', name: 'Бухгалтерія', acceptanceMode: 'always', chooseAssignee: false, clientMode: null, clientId: null, clientName: null,
}]));
// MM-9f (Л6): chooseAssignee — лише true з extranet_choose_assignee; режим і клієнт простору — коли є.
const sp2 = parseSpaces({ spaces: [
  { id: 5, name: 'Клієнт А', extranet_choose_assignee: true, client_mode: 'single', client_id: 77, client_name: 'ТОВ «А»' },
  { id: 6, name: 'Б', extranet_choose_assignee: 'true', client_mode: 'none' },
] });
check('parseSpaces: chooseAssignee true, режим single, клієнт рядком', sp2[0]?.chooseAssignee === true && sp2[0]?.clientMode === 'single'
  && sp2[0]?.clientId === '77' && sp2[0]?.clientName === 'ТОВ «А»');
check('parseSpaces: chooseAssignee — лише булеве true', sp2[1]?.chooseAssignee === false && sp2[1]?.clientMode === 'none' && sp2[1]?.clientId === null);
check('filterByName: регістр', filterByName([{ name: 'Бухгалтерія' }, { name: 'Продаж' }], 'бух').length === 1 && filterByName([{ name: 'X' }], ' ').length === 1);
const cl = parseClients({ clients: [{ id: 12, name: 'ТОВ Ромашка', matched_phone: '0671234567', manager_name: 'Оля', ref_1c: 'x', code_1c: 'y' }, { name: 'без id' }] });
check('parseClients: id рядком, без ref_1c / code_1c', eq(cl, [{ id: '12', name: 'ТОВ Ромашка', phone: '0671234567', manager: 'Оля' }]));
check('parseClients: масив', parseClients([{ id: 1, name: 'A' }]).length === 1);
check('parseTagHints: без уже наявних', eq(parseTagHints({ tags: [{ tag: 'звіт', count: 3 }, { tag: 'терміново', count: 1 }, 'звіт'] }, ['терміново']), ['звіт']));
const mem = parseMembers({ members: [{ user_id: 5, name: 'Оля', avatar_url: null, is_external: false }, { user_id: '7', name: 'Я' }, { user_id: 'x' }] }, '7');
check('parseMembers: форма FoundUser, без себе', eq(mem, [{ user_id: 5, name: 'Оля', avatar_url: null, is_external: false }]));
check('moveFingerprint', moveFingerprint({ error: 'space_move_confirm', move: { fingerprint: 'abc' } }) === 'abc' && moveFingerprint({ move: {} }) === null
  && moveFingerprint(null) === null);

// MM-9e (Л5, Л14): чек-листи, відмітка, файли, батьківське, історія.
{
  const s1 = parsePerms({ can_checklist: true, can_attach: true, can_edit: true }, false);
  check('9e співробітник: checklist / tick = can_checklist', s1.checklist && s1.tick);
  check('9e співробітник: attach = can_attach, parent = can_edit, history', s1.attach && s1.parent && s1.history);
  const s2 = parsePerms({ can_edit: false, can_checklist: false, can_attach: false }, false);
  check('9e співробітник: без прапорців — чек-листи, файли, батьківське закрито; історія є', !s2.checklist && !s2.tick && !s2.attach && !s2.parent && s2.history);
  check('9e співробітник: can_tick не відкриває чек-листів', !parsePerms({ can_tick: true, can_edit_checklist: true }, false).checklist);
  check('9e співробітник: can_attach "true" (рядок) — false', !parsePerms({ can_attach: 'true' }, false).attach);
  const x1 = parsePerms({ can_attach: true, can_edit: true, can_checklist: true }, true);
  check('9e зовнішній: can_attach: true → attach усе одно false', !x1.attach);
  check('9e зовнішній: parent / history — false навіть з can_edit', !x1.parent && !x1.history);
  check('9e зовнішній: can_checklist → checklist і tick', x1.checklist && x1.tick);
  const x2 = parsePerms({ can_edit_checklist: true }, true);
  check('9e зовнішній: can_edit_checklist → checklist', x2.checklist && x2.tick);
  const x3 = parsePerms({ can_tick: true }, true);
  check('9e зовнішній: лише can_tick → tick true, checklist false', x3.tick && !x3.checklist);
  check('9e зовнішній: EXT_ALL — attach / parent / history false', !pe.attach && !pe.parent && !pe.history && pe.checklist && pe.tick);
  // Л13: тексти відмов чек-листів.
  const L13A: [string, number, string][] = [
    ['bad_checklist_title', 400, 'Назва — від 1 до 500 знаків.'],
    ['checklist_not_found', 404, 'Цей чек-лист уже видалено.'],
    ['checklist_item_not_found', 404, 'Цей пункт уже видалено.'],
    ['client_key_conflict', 409, EDIT_FALLBACK],
    ['bad_client_key', 400, EDIT_FALLBACK],
    ['bad_sort_order', 400, EDIT_FALLBACK],
    ['bad_needs_acceptance', 400, EDIT_FALLBACK],
  ];
  for (const [code, st, text] of L13A) check(`9e editError ${code}`, editError(code, st) === text);
  check('9e editError bad_checklist_title = bad_title', editError('bad_checklist_title', 400) === editError('bad_title', 400));
  check('9e editError: вичерпано повтори — NO_LINK', NO_LINK === "Немає зв'язку з Медіорою.");
}

// MM-9e (Л13, коміт Б): файли й батьківське.
{
  const L13B: [string, number, string][] = [
    ['too_large', 400, 'Файл завеликий — до 25 МБ.'],
    ['too_many', 400, 'За раз — до 10 файлів.'],
    ['upload_error', 400, 'Не вдалося завантажити файл.'],
    ['bad_attachment_name', 400, 'Назва файлу — до 255 знаків, без / і \\.'],
    ['ext_blocked', 400, 'Такий тип файлу не можна додати.'],
    ['attachment_not_found', 404, 'Цей файл уже видалено.'],
    ['parent_cycle', 400, 'Не можна: це завдання — серед підзавдань вибраного.'],
    ['parent_not_found', 404, 'Завдання не знайдено або тобі його не видно.'],
    ['bad_parent_id', 400, 'Не вдалося змінити батьківське завдання.'],
    ['inline_attachment', 409, EDIT_FALLBACK],
    ['budget_changed', 409, EDIT_FALLBACK],
    ['agreed_request_open', 409, EDIT_FALLBACK],
    ['agreed_client_only', 409, EDIT_FALLBACK],
    ['agreed_reparent_blocked', 409, EDIT_FALLBACK],
  ];
  for (const [code, st, text] of L13B) check(`9e editError ${code}`, editError(code, st) === text);
  check('9e editError: тексти 9d — без змін', editError('bad_title', 400) === 'Назва — від 1 до 500 знаків.' && editError('not_found', 404) === 'Завдання не знайдено або тобі його не видно.');
}

// MM-9g (Л11, Л14): правка опису — perms.description.
{
  check('9g свій з can_edit — опис так', parsePerms({ can_edit: true }, false).description);
  check('9g свій без can_edit — опис ні', !parsePerms({ can_edit: false, can_attach: true, can_checklist: true }, false).description);
  check('9g свій: can_edit не true (рядок) — ні', !parsePerms({ can_edit: 'true' }, false).description);
  check('9g зовнішній з can_edit — опис так', parsePerms({ can_edit: true }, true).description);
  check('9g зовнішній без can_edit — опис ні', !parsePerms({ can_edit_due: true, can_checklist: true }, true).description);
  check('9g NO_PERMS / відсутні прапорці — ні', !parsePerms({}, false).description && !parsePerms(null, true).description);
}

// MM-9h2 (Л2, Л6): перейменування файла — як веб.
{
  check('9h2 splitExt: «Теста.png»', eq(splitExt('Теста.png'), { base: 'Теста', ext: '.png' }));
  check('9h2 splitExt: «Теста.png.png» — розширення лише останнє', eq(splitExt('Теста.png.png'), { base: 'Теста.png', ext: '.png' }));
  check('9h2 splitExt: «.env» — крапка на початку не розширення', eq(splitExt('.env'), { base: '.env', ext: '' }));
  check('9h2 splitExt: «README» — без розширення', eq(splitExt('README'), { base: 'README', ext: '' }));
  check('9h2 splitExt: «a.b.c.pdf»', eq(splitExt('a.b.c.pdf'), { base: 'a.b.c', ext: '.pdf' }));
  check('9h2 renameStem: «Звіт.PNG» з «.png» — регістр не важить', renameStem('Звіт.PNG', '.png') === 'Звіт');
  check('9h2 renameStem: «Звіт» з «.png» — як є', renameStem('Звіт', '.png') === 'Звіт');
  check('9h2 renameStem: « Звіт .png » — trim до і після зняття', renameStem(' Звіт .png ', '.png') === 'Звіт');
  check('9h2 renameStem: «.png» з «.png» — порожньо', renameStem('.png', '.png') === '');
  check('9h2 renameStem: без ext — лише trim', renameStem('  Звіт.png  ', '') === 'Звіт.png');
}

console.log(`${pass} PASS / ${fail} FAIL`);
if (fail) (globalThis as unknown as { process: { exitCode: number } }).process.exitCode = 1;
