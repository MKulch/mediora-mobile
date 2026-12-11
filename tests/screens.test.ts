// MM-5b Т1 (Л1, Л3–Л9), MM-5c Т1 (Л3–Л9, Л13): тексти й заборони екранів і маршрутів — читає вихідні файли як текст.
// Запуск: node --experimental-strip-types tests/screens.test.ts
let pass = 0;
let fail = 0;
function check(name: string, ok: boolean): void {
  if (ok) pass++;
  else { fail++; console.log('FAIL: ' + name); }
}

// Без @types/node у проєкті: fs — через process.getBuiltinModule (Node ≥ 22.3).
type Fs = {
  readFileSync(p: URL, enc: 'utf8'): string;
  readdirSync(p: URL, o?: { recursive: boolean }): string[];
};
const fs = (globalThis as unknown as { process: { getBuiltinModule(n: string): Fs } }).process.getBuiltinModule('node:fs');
const read = (p: string) => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');

const SCREENS = fs.readdirSync(new URL('../src/screens/', import.meta.url)).filter((f) => f.endsWith('.tsx'));
check('екрани на місці', ['LoginScreen.tsx', 'UpdateScreen.tsx', 'StatusScreens.tsx', 'TabPlaceholder.tsx', 'ProfileScreen.tsx',
  'ChatsScreen.tsx', 'TabHeader.tsx', 'ChatScreen.tsx'].every((f) => SCREENS.includes(f)));
check('HomeScreen.tsx прибрано', !SCREENS.includes('HomeScreen.tsx'));
const src: Record<string, string> = {};
for (const f of SCREENS) src[f] = read('src/screens/' + f);

// MM-5c (Л3): маршрути — усі файли app/**/*.tsx (Windows дає \ у recursive).
const ROUTES = fs.readdirSync(new URL('../app/', import.meta.url), { recursive: true })
  .map((f) => f.replace(/\\/g, '/')).filter((f) => f.endsWith('.tsx'));
const route: Record<string, string> = {};
for (const f of ROUTES) route[f] = read('app/' + f);
check('маршрути Л3 на місці', ['_layout.tsx', 'login.tsx', 'profile.tsx', '(tabs)/_layout.tsx', '(tabs)/index.tsx',
  '(tabs)/notifications.tsx', '(tabs)/tasks.tsx'].every((f) => ROUTES.includes(f)));
for (const f of ROUTES) {
  if (f.endsWith('_layout.tsx')) continue;
  const lines = route[f].split('\n').filter((l) => l.trim() !== '').length;
  check(`app/${f}: тонка обгортка (${lines} ≤ 25 рядків)`, lines <= 25);
}

// (а) назва; (б) заборони стилів — екрани й маршрути (expo-constants — лише в екранах: версію дають маршрути).
const BANNED: [string, RegExp][] = [
  ['«Mediora Mobile»', /Mediora Mobile/],
  ['шістнадцятковий колір', /#[0-9a-fA-F]{3}(?:[0-9a-fA-F]{3})?\b/],
  ["'white'", /'white'/],
  ["'black'", /'black'/],
  ['rgb(', /rgba?\(/],
  ['allowFontScaling={false}', /allowFontScaling=\{false\}/],
  ['tabBarAllowFontScaling: false', /tabBarAllowFontScaling:\s*false/],
  ['maxFontSizeMultiplier', /maxFontSizeMultiplier/],
  ['fontWeight', /fontWeight/],
];
for (const f of SCREENS) for (const [name, re] of [...BANNED, ['expo-constants', /expo-constants/] as [string, RegExp]]) {
  check(`${f}: без ${name}`, !re.test(src[f]));
}
for (const f of ROUTES) for (const [name, re] of BANNED) check(`app/${f}: без ${name}`, !re.test(route[f]));

// MM-7f (Л1): бульбашка винесена в MessageBubble.tsx — перевірки розмови дивляться на обидва файли.
src['ChatScreen.tsx'] += String.fromCharCode(10) + (src['MessageBubble.tsx'] ?? '');
function has(f: string, list: string[]) {
  for (const s of list) check(`${f}: містить ${s}`, src[f].includes(s));
}
function hasRoute(f: string, list: string[]) {
  for (const s of list) check(`app/${f}: містить ${s}`, route[f].includes(s));
}

// (в) вхід
const login = 'LoginScreen.tsx';
has(login, [
  '>Mediora<', '>або<', '`Версія ${version}`',
  'Увійти через Google', 'Входимо…', 'Сесію завершено. Увійди знову.', 'Вхід паролем (розробка)',
  '"Пошта"', '"Пароль"', "'Увійти'",
  'accessibilityLiveRegion="polite"', 'announceForAccessibility', 'BackHandler', 'sub.remove()',
  'returnKeyType="next"', 'returnKeyType="go"', 'autoComplete="current-password"', 'autoComplete="email"',
  'secureTextEntry', 'variant="google"', 'accessibilityRole="header"', 'accessible={false}', 'logo-tile.png',
  'maxWidth: 400', 'loginErrorText(',
]);
check(`${login}: «Увійди своїм акаунтом» прибрано`, !src[login].includes('Увійди своїм акаунтом'));
check(`${login}: «Робочий акаунт Медіори» прибрано`, !src[login].includes('Робочий акаунт Медіори'));
const inputs = (src[login].match(/<TextInput\s/g) ?? []).length;
const labels = (src[login].match(/accessibilityLabel=/g) ?? []).length;
check(`${login}: кожне поле з accessibilityLabel (${inputs}/${labels})`, inputs >= 2 && inputs === labels);
check('app/login.tsx: версія передається у LoginScreen',
  /<LoginScreen[\s\S]*?version=\{Constants\.expoConfig\?\.version/.test(route['login.tsx']));
// (г) «Онови застосунок»
const update = 'UpdateScreen.tsx';
has(update, [
  'Онови застосунок</', "'Онови застосунок, щоб продовжити.'", '`Твоя версія — ${currentVersion}, потрібна — ${minVersion} або новіша.`',
  'Встанови нову версію Mediora і відкрий застосунок знову.', 'label="Спробувати ще"', 'variant="secondary" label="Вийти"',
  'accessibilityRole="header"', 'accessible={false}', 'logo-tile.png', 'maxWidth: 400', '<Screen scroll centered>',
]);

// (д) MM-5c: корінь, вкладки, порожні стани, профіль
hasRoute('_layout.tsx', [
  'SplashScreen.preventAutoHideAsync()', 'SPLASH_MAX_MS = 3000', 'FONTS_MAX_MS = 10000', "title: 'Профіль'",
  "headerBackButtonDisplayMode: 'minimal'", 'headerShown: true', 'guard={signedIn}', 'guard={!signedIn}',
  'name="(tabs)"', 'name="profile"', 'name="login"', '<SessionProvider>',
]);
check('app/_layout.tsx: Stack.Protected — двічі', (route['_layout.tsx'].match(/<Stack\.Protected\s/g) ?? []).length === 2);
check('app/_layout.tsx: без ручних router.replace', !/router\.replace/.test(route['_layout.tsx']));
hasRoute('(tabs)/_layout.tsx', [
  'backBehavior="firstRoute"', "from 'expo-router/js-tabs'", 'headerShown: false', 'tabBarHideOnKeyboard: true',
  "title: 'Чати'", "title: 'Сповіщення'", "title: 'Мої завдання'", 'tabBarAccessibilityLabel: t.title',
  "'chatbubbles-outline'", "'chatbubbles'", "'notifications-outline'", "'notifications'", "'checkbox-outline'", "'checkbox'",
]);
check('(tabs)/_layout.tsx: порядок Чати → Сповіщення → Мої завдання', (() => {
  const s = route['(tabs)/_layout.tsx'];
  const a = s.indexOf("name: 'index'"), b = s.indexOf("name: 'notifications'"), c = s.indexOf("name: 'tasks'");
  return a >= 0 && a < b && b < c;
})());
hasRoute('(tabs)/index.tsx', ['<ChatsScreen />']);
// MM-8a (Л7): «Сповіщення» — екран замість заглушки.
hasRoute('(tabs)/notifications.tsx', ['<NotificationsScreen />']);
check('app/(tabs)/notifications.tsx: без TabPlaceholder', !route['(tabs)/notifications.tsx'].includes('TabPlaceholder'));
// MM-9a (Л7): «Мої завдання» — екран замість заглушки (TabPlaceholder.tsx лишається).
hasRoute('(tabs)/tasks.tsx', ['<TasksScreen />']);
check('app/(tabs)/tasks.tsx: без TabPlaceholder', !route['(tabs)/tasks.tsx'].includes('TabPlaceholder'));
has('TabPlaceholder.tsx', ['>Скоро тут<', 'insets="top"', 'accessible={false}', 'maxWidth: 320', '<Screen scroll', '<TabHeader title={title} />']);
// MM-7a (Б): заголовок вкладок — спільний TabHeader.tsx.
has('TabHeader.tsx', ['accessibilityLabel="Профіль"', 'accessibilityRole="header"', 'accessibilityRole="button"', "router.push('/profile')"]);
has('ProfileScreen.tsx', [
  "'Вийти з Медіори на цьому телефоні?'", "text: 'Скасувати', style: 'cancel'", "text: 'Вийти', style: 'destructive'",
  'variant="destructive" label="Вийти"', '`Версія ${version}`', 'accessibilityRole="header"', '__DEV__ && devLine',
  'insets="bottom"', '<Screen scroll',
]);

// (е) MM-5d: тема на вибір і аватар (Л4–Л8)
const profile = 'ProfileScreen.tsx';
has(profile, [
  '>Тема<', "'Як у системі'", "'Світла'", "'Темна'", 'accessibilityRole="radio"', 'accessibilityState={{ checked }}',
  'checked', '<Avatar', 'size={72}', 'theme.setPreference(', 'accessibilityLabel="Тема"',
]);
check(`${profile}: radiogroup — рівно 1`, (src[profile].match(/accessibilityRole="radiogroup"/g) ?? []).length === 1);
check(`${profile}: варіанти теми — масив із трьох у порядку system → light → dark`,
  /THEME_OPTIONS[^=]*=\s*\[\s*\{\s*value: 'system', label: 'Як у системі' \},\s*\{\s*value: 'light', label: 'Світла' \},\s*\{\s*value: 'dark', label: 'Темна' \},\s*\]/
    .test(src[profile]));
has('TabHeader.tsx', ['<Avatar', 'size={32}', 'accessibilityLabel="Профіль"', 'useSession()']);
const pref = read('src/theme/preference.ts');
check('src/theme/preference.ts: ключ mediora.themePreference', pref.includes("'mediora.themePreference'"));
const avatar = read('src/ui/Avatar.tsx');
for (const [name, re] of BANNED) check(`src/ui/Avatar.tsx: без ${name}`, !re.test(avatar));
for (const s of ['accessible={false}', 'accessibilityIgnoresInvertColors', 'onError', 'minWidth: size', 'minHeight: size', 'initials(name)']) {
  check(`src/ui/Avatar.tsx: містить ${s}`, avatar.includes(s));
}

// (є) MM-6: пуші (Л5, Л9)
const PUSH = fs.readdirSync(new URL('../src/push/', import.meta.url)).filter((f) => /\.tsx?$/.test(f));
check('src/push: PushProvider.tsx, pushCore.ts, devicesApi.ts на місці',
  ['PushProvider.tsx', 'pushCore.ts', 'devicesApi.ts'].every((f) => PUSH.includes(f)));
const pushSrc: Record<string, string> = {};
for (const f of PUSH) pushSrc[f] = read('src/push/' + f);
// MM-7d (Л10): PUSH_AVAILABLE (StoreClient) переїхав у tray.ts.
for (const s of ['DEFAULT_ACTION_IDENTIFIER', "'default'", 'Сповіщення', 'dismissAllNotificationsAsync']) {
  check(`src/push/PushProvider.tsx: містить ${s}`, (pushSrc['PushProvider.tsx'] ?? '').includes(s));
}
for (const f of PUSH) {
  check(`src/push/${f}: без console.`, !/console\./.test(pushSrc[f]));
  check(`src/push/${f}: без /app/devices/current`, !pushSrc[f].includes('/app/devices/current'));
}
hasRoute('_layout.tsx', ['<PushProvider>', '<PushRouteHandler />']);
// MM-6 (Б): картка дозволу (Л6, Л7); заборони Л8 — циклом по SCREENS вище (PushBanner.tsx у src/screens).
check('екран PushBanner.tsx на місці', SCREENS.includes('PushBanner.tsx'));
has('PushBanner.tsx', [
  "'Увімкни сповіщення'", "'Щоб не пропустити нові повідомлення й завдання.'", 'label="Увімкнути"', 'label="Не зараз"',
  "'Сповіщення вимкнено'", "'Увімкни їх у налаштуваннях телефона.'", 'label="Відкрити налаштування"',
  '<Button', 'notifications-outline', 'accessible={false}', 'variant="secondary"', "flexWrap: 'wrap'", 'usePush()',
]);
has('TabHeader.tsx', ['<PushBanner />']);
check('TabPlaceholder.tsx: без власного заголовка й PushBanner', !/<PushBanner|router\.push/.test(src['TabPlaceholder.tsx']));
// MM-7a (Б): екран «Чати» (Л7, Л8); заборони Л9 — циклом по SCREENS вище.
has('ChatsScreen.tsx', [
  "'Усі'", "'Непрочитані'", "'Групи'", 'accessibilityLabel="Фільтр чатів"', '>Чекають на тебе<', "'@ тебе'", "'питання'",
  "'особисто'", `"Немає зв'язку з Медіорою."`, "'Не вдалося завантажити чати.'", 'label="Спробувати ще"',
  `"Немає зв'язку. Показуємо те, що вже завантажено."`, "'Не вдалося оновити. Показуємо те, що вже завантажено.'",
  '>Розмов ще немає<', '>Тут будуть твої особисті чати й групи з Медіори.<', "'Усе прочитано'", "'Груп поки немає'",
  'accessibilityLabel="Завантаження…"', '<TabHeader title="Чати">', '<Screen insets="top">', 'FlatList', 'RefreshControl',
  'accessibilityRole="radiogroup"', 'accessibilityRole="radio"', 'accessibilityState={{ checked }}', 'useMessenger()',
  'waitingList(', 'rowLabel(', 'useMedioraImage(', 'colorKey={', 'showWaiting', 'accessibilityLiveRegion="polite"', 'progressBackgroundColor={c.surface}',
]);

// (ж) MM-7a (А): список чатів — дані лише в пам'яті (Л2), провайдер (Л5), значок вкладки (Л6).
const MSG = fs.readdirSync(new URL('../src/messenger/', import.meta.url)).filter((f) => /\.tsx?$/.test(f));
check('src/messenger: messengerCore.ts, messengerApi.ts, MessengerProvider.tsx на місці',
  ['messengerCore.ts', 'messengerApi.ts', 'MessengerProvider.tsx'].every((f) => MSG.includes(f)));
const msgSrc: Record<string, string> = {};
for (const f of MSG) msgSrc[f] = read('src/messenger/' + f);
for (const f of MSG) {
  for (const [name, re] of [['console.', /console\./], ['AsyncStorage', /AsyncStorage/], ['SecureStore', /SecureStore/],
    ['шістнадцятковий колір', /#[0-9a-fA-F]{3}(?:[0-9a-fA-F]{3})?\b/]] as [string, RegExp][]) {
    // MM-7c (Л6): AsyncStorage — лише waitingPref.ts (вибір «Чекають на тебе», не дані розмов).
    if (name === 'AsyncStorage' && f === 'waitingPref.ts') continue;
    check(`src/messenger/${f}: без ${name}`, !re.test(msgSrc[f]));
  }
}
check('src/messenger/messengerCore.ts: без react-native / expo', !/from '(react-native|expo)/.test(msgSrc['messengerCore.ts'] ?? ''));
for (const s of ['session.authed(', 'AppState', 'parseConversations(']) {
  check(`src/messenger/MessengerProvider.tsx: містить ${s}`, (msgSrc['MessengerProvider.tsx'] ?? '').includes(s));
}
hasRoute('_layout.tsx', ['<MessengerProvider>']);
// MM-7b (А): нитка розмови — ядро без react-native / expo; «прочитано» у списку (Л6). Заборони Л2 — циклом по MSG вище.
check('src/messenger: threadCore.ts на місці', MSG.includes('threadCore.ts'));
check('src/messenger/threadCore.ts: без react-native / expo', !/from '(react-native|expo)/.test(msgSrc['threadCore.ts'] ?? ''));
check('src/messenger/MessengerProvider.tsx: містить markReadLocal', (msgSrc['MessengerProvider.tsx'] ?? '').includes('markReadLocal'));
for (const s of ['/messages', '/read', "method: 'POST'", 'up_to_message_id']) {
  check(`src/messenger/messengerApi.ts: містить ${s}`, (msgSrc['messengerApi.ts'] ?? '').includes(s));
}
// MM-7b (Б): екран розмови (Л7, Л8); заборони Л9 — циклами BANNED по SCREENS і ROUTES вище.
check('маршрут chat/[id].tsx на місці', ROUTES.includes('chat/[id].tsx'));
hasRoute('chat/[id].tsx', ['<ChatScreen', 'useLocalSearchParams']);
hasRoute('_layout.tsx', ['name="chat/[id]"', "title: 'Розмова'"]);
has('ChatScreen.tsx', [
  "'Розмова'", '>Нові повідомлення<', '>Повідомлення видалено<', "'змінено · '", "'Файл без назви'", "'Невідомий'",
  '>Повідомлень ще немає.<', `"Немає зв'язку з Медіорою."`, "'Розмова недоступна.'", "'Не вдалося завантажити розмову.'",
  'label="Спробувати ще"', 'accessibilityLabel="Завантаження…"', 'inverted', 'onEndReached', 'threadItems(', 'messageLabel(',
  'useThread(', '<Stack.Screen options={{ title, headerTitle: () => <ChatTitle', 'accessibilityRole="header"', '<FileBadge', 'numberOfLines={2}',
  '<Screen insets="bottom" keyboard background="chatBg">',
]);
// MM-7c (Б): надсилання (Л9, Л10).
has('ChatScreen.tsx', [
  'placeholder="Повідомлення"', 'accessibilityLabel="Повідомлення"', "accessibilityLabel={editing ? 'Зберегти' : 'Надіслати'}", 'accessibilityLabel="Швидкі відповіді"',
  '{progressLabel(o.progress)}', "'Не надіслано'", '>Повторити<', '>Видалити<', 'TextInput', 'multiline', 'keyboard', 'quickReplies(',
  'outgoingLabel(', 'retry', 'discard', "'out:'", 'accessibilityState={{ disabled:', "name={editing ? 'checkmark' : 'send'}",
]);
for (const s of ['uuidV4(', 'sendMessage(', 'retryWait(', 'reloadQuiet', 'failReason(', 'parseMessage(']) {
  check(`src/messenger/useThread.ts: містить ${s}`, (msgSrc['useThread.ts'] ?? '').includes(s));
}
check('src/messenger/sendCore.ts на місці, без react-native / expo',
  MSG.includes('sendCore.ts') && !/from '(react-native|expo)/.test(msgSrc['sendCore.ts'] ?? ''));
for (const s of ['client_key: clientKey', "method: 'POST'"]) {
  check(`src/messenger/messengerApi.ts: містить ${s}`, (msgSrc['messengerApi.ts'] ?? '').includes(s));
}
check('src/messenger/MessengerProvider.tsx: reloadQuiet = load(false)', (msgSrc['MessengerProvider.tsx'] ?? '').includes('useCallback(() => load(false)'));
for (const s of ['markRead(', 'markReadLocal(', 'session.authed(', 'mergeMessages(', 'parsePage(']) {
  check(`src/messenger/useThread.ts: містить ${s}`, (msgSrc['useThread.ts'] ?? '').includes(s));
}
has('ChatsScreen.tsx', ["router.push('/chat/'", 'accessibilityRole="button"', 'styles.pressed']);
// MM-7h3: + кнопки «Нова розмова», «Пошук повідомлень» і рядок «Нова група» (було 2).
check('ChatsScreen.tsx: рядок, картка, «Нова розмова», «Нова група», лупа — Pressable з accessibilityRole="button" (5)',
  (src['ChatsScreen.tsx'].match(/accessibilityRole="button"/g) ?? []).length === 5);
// MM-7c (А): компактний заголовок вкладок (Л7), фото й кольори аватарів (Л3, Л4), перемикач (Л6).
has('TabHeader.tsx', ['children', 'accessibilityRole="header"', 'accessibilityLabel={title}', 'useMedioraImage(', 'colorKey={']);
check('TabHeader.tsx: без великої видимої назви (variant="title")', !src['TabHeader.tsx'].includes('variant="title"'));
check('ChatsScreen.tsx: без <TabHeader title="Чати" /> і avatarUri(',
  !src['ChatsScreen.tsx'].includes('<TabHeader title="Чати" />') && !src['ChatsScreen.tsx'].includes('avatarUri('));
check('ChatsScreen.tsx: фільтри — у TabHeader, не в ListHeaderComponent',
  src['ChatsScreen.tsx'].indexOf('<TabHeader title="Чати">') < src['ChatsScreen.tsx'].indexOf('accessibilityLabel="Фільтр чатів"'));
has(profile, ['>Чати<', '>Показувати «Чекають на тебе»<', '>Згадки, питання й особисті повідомлення — над списком чатів.<',
  'accessibilityLabel="Показувати «Чекають на тебе»"', '<Switch', 'setShowWaiting', 'useMedioraImage(', 'colorKey={Number(user.id)}']);
const MEDIA = fs.readdirSync(new URL('../src/media/', import.meta.url)).filter((f) => /\.tsx?$/.test(f));
check('src/media: imageSource.ts, useMedioraImage.ts на місці', ['imageSource.ts', 'useMedioraImage.ts'].every((f) => MEDIA.includes(f)));
for (const f of MEDIA) check(`src/media/${f}: без console.`, !/console\./.test(read('src/media/' + f)));
check('src/media/imageSource.ts: без react-native / expo', !/from '(react-native|expo)/.test(read('src/media/imageSource.ts')));
check("src/messenger/waitingPref.ts: ключ 'mediora.showWaiting'", (msgSrc['waitingPref.ts'] ?? '').includes("'mediora.showWaiting'"));
hasRoute('(tabs)/_layout.tsx', ['tabBarBadge', 'badgeText(', 'Чати, непрочитаних розмов: ', 'c.badge', 'c.onBadge']);

// MM-7c2 (Л4): клавіатура — відступ за її висотою замість KeyboardAvoidingView; тло розмови й вхідні бульбашки.
const screenUi = read('src/ui/Screen.tsx');
check('src/ui/Screen.tsx: без KeyboardAvoidingView', !screenUi.includes('KeyboardAvoidingView'));
check('src/ui/Screen.tsx: містить useKeyboardInset(', screenUi.includes('useKeyboardInset('));
const kbInset = read('src/ui/useKeyboardInset.ts');
for (const s of ['keyboardDidShow', 'keyboardDidHide', 'keyboardWillShow', 'keyboardWillHide', '.remove()']) {
  check(`src/ui/useKeyboardInset.ts: містить ${s}`, kbInset.includes(s));
}
has('ChatScreen.tsx', ['background="chatBg"', 'c.bubbleIn', 'bubbleInMuted']);
check('ChatScreen.tsx: без bubbleOther', !src['ChatScreen.tsx'].includes('bubbleOther'));
// MM-7c2 (Л8): серії й аватари в нитці, аватар і назва в заголовку.
// MM-7h2 (Л5): заголовок став кнопкою «Про розмову» — назва і кількість для читача екрана (було: header з accessibilityLabel={title}).
has('ChatScreen.tsx', ['headerTitle', 'useMedioraImage(', '<Avatar', 'item.last', "accessibilityLabel={subtitle ? title + ', ' + subtitle : title}",
  'numberOfLines={1}', 'm.author.avatar_url']);

// MM-7d (Л15): реальний час — потік, нитка, список, шторка.
has('ChatScreen.tsx', ['typingText', 'notifyTyping(', 'checkmark-done', 'accessibilityLiveRegion']);
has('ChatsScreen.tsx', ['waitingList(conversations ?? [], mentioned)']);
check('ChatsScreen.tsx: без NO_MENTIONS', !src['ChatsScreen.tsx'].includes('NO_MENTIONS'));
const live = msgSrc['useLiveStream.ts'] ?? '';
for (const s of ["from 'expo/fetch'", 'authHeaders(', 'abort(', 'backoffMs(', 'chunk(', "'text/event-stream'"]) {
  check(`src/messenger/useLiveStream.ts: містить ${s}`, live.includes(s));
}
check('src/messenger/useLiveStream.ts: без Authorization', live !== '' && !live.includes('Authorization'));
for (const s of ['useLiveStream(', 'mentions_you', 'clearStale(']) {
  check(`src/messenger/MessengerProvider.tsx: містить ${s}`, (msgSrc['MessengerProvider.tsx'] ?? '').includes(s));
}
for (const s of ['liveMessage(', 'getSince(', 'initialSince(', 'dismissChat(']) {
  check(`src/messenger/useThread.ts: містить ${s}`, (msgSrc['useThread.ts'] ?? '').includes(s));
}
for (const s of ['addNotificationReceivedListener', 'readPush(', 'import { PUSH_AVAILABLE']) {
  check(`src/push/PushProvider.tsx: містить ${s}`, (pushSrc['PushProvider.tsx'] ?? '').includes(s));
}
check('src/push/tray.ts: PUSH_AVAILABLE зі StoreClient', (pushSrc['tray.ts'] ?? '').includes('StoreClient'));
check('src/messenger: liveBus.ts, useLiveStream.ts на місці', ['liveBus.ts', 'useLiveStream.ts'].every((f) => MSG.includes(f)));
check('src/push: tray.ts на місці', PUSH.includes('tray.ts'));
// MM-7e (Л5): текст як у вебі — посилання, код, «Переслано», дії посилань для читача екрана.
has('ChatScreen.tsx', ['richBody(', 'Linking.openURL', 'safeHref(', 'codeFont(', 'accessibilityActions', 'nestedScrollEnabled',
  'Переслано · ', 'Відкрити посилання']);
check('src/messenger: richText.ts на місці', MSG.includes('richText.ts'));
// MM-7e Б (Л12): фото в бульбашці й перегляд на весь екран.
check('PhotoViewer.tsx на місці', SCREENS.includes('PhotoViewer.tsx'));
// MM-7f: збільшення й завантаження — у ZoomableImage.tsx / VideoPage.tsx (перевірки нижче).
has('PhotoViewer.tsx', ['Modal', 'pagingEnabled', 'onRequestClose', 'accessibilityLabel="Закрити"',
  'statusBarTranslucent', 'Фото: ', 'viewerBg', 'onViewer']);
// MM-9c: адреса файлу — useAttachmentPath() (Л8).
has('ChatScreen.tsx', ['isInlineImage(', 'useAttachmentPath()(', 'PhotoViewer', 'onError=']);
// MM-7f А (Л7): кнопка «вниз» і читачі в групі.
check('MessageBubble.tsx, ReadersSheet.tsx на місці', ['MessageBubble.tsx', 'ReadersSheet.tsx'].every((f) => SCREENS.includes(f)));
has('ChatScreen.tsx', ['scrollToOffset', 'onScroll', 'showJump(', 'newCount(', 'До останніх повідомлень', ', нових: ', "'99+'",
  'heads', 'headsLabel(', '"chevron-down"', 'ReadersSheet', 'hitSlop']);
check('ChatScreen.tsx: без «Переглянули»', !src['ChatScreen.tsx'].includes('Переглянули'));
has('ReadersSheet.tsx', ['>Прочитали<', 'Modal', 'onRequestClose', 'accessibilityRole="header"', 'useMedioraImage(', 'readersOf(',
  'c.scrim', "localeCompare(b.name, 'uk')", 'label="Закрити"', 'numberOfLines={1}']);
// MM-7f Б (Л12): жести й відео.
check('ZoomableImage.tsx, VideoPage.tsx на місці', ['ZoomableImage.tsx', 'VideoPage.tsx'].every((f) => SCREENS.includes(f)));
hasRoute('_layout.tsx', ['GestureHandlerRootView', "from 'react-native-gesture-handler'"]);
has('PhotoViewer.tsx', ['GestureHandlerRootView', '<ZoomableImage', '<VideoPage', 'isPlayableVideo(', 'scrollEnabled={!zoomed}', 'Відео: ']);
check('PhotoViewer.tsx: без maximumZoomScale', !src['PhotoViewer.tsx'].includes('maximumZoomScale'));
has('ZoomableImage.tsx', ['usePinchGesture', 'usePanGesture', 'useTapGesture', 'GestureDetector', 'useSharedValue', 'useAnimatedStyle',
  'withTiming', 'useMedioraImage(', 'useAttachmentPath()(f.id, true)', 'numberOfTaps: 2', 'enabled: zoomed', 'resizeMode="contain"']);
check('ZoomableImage.tsx: без застарілого Gesture.', !/Gesture./.test(src['ZoomableImage.tsx']));
has('VideoPage.tsx', ['useVideoPlayer', 'VideoView', 'nativeControls', 'contentFit="contain"', 'pause()', 'useAttachmentPath()(f.id, false)', 'useMedioraImage(']);
check('VideoPage.tsx: без автостарту', !src['VideoPage.tsx'].includes('.play('));
has('ChatScreen.tsx', ['isPlayableVideo(', '"play-circle"', 'Відео: ', 'accessibilityRole="button"']);
const MSG_ALL = fs.readdirSync(new URL('../src/messenger/', import.meta.url)).filter((f) => /.tsx?$/.test(f));
for (const f of MSG_ALL) check(`src/messenger/${f}: без console.`, !/console./.test(read('src/messenger/' + f)));
// MM-7f (Л8): нові пакети — рівно версії SDK 58.
const deps = (JSON.parse(read('package.json')) as { dependencies: Record<string, string> }).dependencies;
check('package.json: expo-video ~58.0.14', deps['expo-video'] === '~58.0.14');
check('package.json: react-native-gesture-handler ~3.3.0', deps['react-native-gesture-handler'] === '~3.3.0');
check('package.json: react-native-reanimated 4.7.1', deps['react-native-reanimated'] === '4.7.1');
check('package.json: react-native-worklets 0.13.0', deps['react-native-worklets'] === '0.13.0');
// MM-7h8 (Л3): виняток — заміри SharedScreen.tsx, лише рядком `if (__DEV__) console.log(`[shared] …`.
const DEV_LOG = 'if (__DEV__) console.log(`[shared] ';
// MM-8c (Л2): і заміри NotificationsScreen.tsx — лише рядком `if (__DEV__) console.log(`[notify] …`.
const DEV_NOTIFY = 'if (__DEV__) console.log(`[notify] ';
// MM-9h (Л3): і TaskDescScreen.tsx — лише рядком `if (__DEV__) console.log('[desc]', …` (таймер onReady).
const DEV_DESC = "if (__DEV__) console.log('[desc]', ";
for (const f of SCREENS) {
  const t = f === 'SharedScreen.tsx' ? src[f].split(DEV_LOG).join('') : f === 'NotificationsScreen.tsx' ? src[f].split(DEV_NOTIFY).join('')
    : f === 'TaskDescScreen.tsx' ? src[f].split(DEV_DESC).join('') : src[f];
  check(`src/screens/${f}: без console.`, !/console\./.test(t));
}
// MM-7f2 А (Л6): файли — відкрити чи поділитись.
has('MessageBubble.tsx', ['function FileRow', '<FileRow', 'shareAttachment(', 'Не вдалося завантажити файл. Спробуй ще раз.',
  'useAttachmentPath()(f.id, false)', "`Файл${k.name ? ` ${k.name}` : ''}: ${name}", 'accessibilityState={{ busy }}', 'minHeight: minTouch',
  '<ActivityIndicator', '<FileBadge']);
has('PhotoViewer.tsx', ['"Поділитись"', '"share-outline"', 'shareAttachment(', 'path(cur.id, false)', 'accessibilityState={{ busy }}',
  'Не вдалося завантажити файл. Спробуй ще раз.']);
const fileShare = read('src/media/fileShare.ts');
for (const s of ['Paths.cache', "'mediora-files'", 'staleDirs(', 'idempotent: true', 'FILE_CACHE_MAX_AGE', 'safeFileName(', 'purgeFileCache']) {
  check(`fileShare.ts: ${s}`, fileShare.includes(s));
}
check('fileShare.ts: без console.', !/console\./.test(fileShare));
check('fileShare.ts: без Authorization і Bearer', !/Authorization|Bearer/.test(fileShare));
check('PushProvider.tsx: purgeFileCache()', read('src/push/PushProvider.tsx').includes('void purgeFileCache();'));
check('package.json: expo-file-system ~58.0.16', deps['expo-file-system'] === '~58.0.16');
check('package.json: expo-sharing ~58.0.24', deps['expo-sharing'] === '~58.0.24');
// MM-7f2 Б (Л10): тихий «прочитано» у фоні.
const entry = read('index.ts');
const iTask = entry.indexOf("import './src/push/readTask'");
const iRouter = entry.indexOf("import 'expo-router/entry'");
check('index.ts: readTask раніше за expo-router/entry', iTask >= 0 && iRouter >= 0 && iTask < iRouter);
check('package.json: main = index.ts', (JSON.parse(read('package.json')) as { main: string }).main === 'index.ts');
check('package.json: expo-task-manager ~58.0.15', deps['expo-task-manager'] === '~58.0.15');
const readTask = read('src/push/readTask.ts');
for (const s of ['defineTask(', 'registerTaskAsync(', 'PUSH_AVAILABLE', 'dismissChat(', 'BackgroundNotificationTaskResult.NoData', "'mediora-read-push'", 'taskReadPush(']) {
  check(`readTask.ts: ${s}`, readTask.includes(s));
}
check('readTask.ts: без console., fetch( і /api/', !/console\.|fetch\(|\/api\//.test(readTask));
const notifPlugin = (JSON.parse(read('app.json')) as { expo: { plugins: unknown[] } }).expo.plugins
  .find((p) => Array.isArray(p) && p[0] === 'expo-notifications') as [string, Record<string, unknown>] | undefined;
check('app.json: enableBackgroundRemoteNotifications = true', notifPlugin?.[1].enableBackgroundRemoteNotifications === true);

// MM-7g А (Л6): надсилання файлів — multipart, прогрес, бульбашка відправки.
const httpSrc = read('src/api/http.ts');
for (const s of ['requestForm', 'XMLHttpRequest', 'upload.onprogress', 'withCredentials = false', 'FormData', 'buildHeaders(', 'apiBaseUrl()']) {
  check(`src/api/http.ts: містить ${s}`, httpSrc.includes(s));
}
check("src/api/http.ts: без 'Content-Type': 'multipart", !/'Content-Type':\s*'multipart/.test(httpSrc));
check('src/api/http.ts: без console.', !/console\./.test(httpSrc));
for (const s of ['sendMessageFiles', "'files'", 'client_key', 'requestForm(']) {
  check(`src/messenger/messengerApi.ts: містить ${s}`, (msgSrc['messengerApi.ts'] ?? '').includes(s));
}
for (const s of ['sendMessageFiles(', 'o.files', 'progress:']) {
  check(`src/messenger/useThread.ts: містить ${s}`, (msgSrc['useThread.ts'] ?? '').includes(s));
}
has('ChatScreen.tsx', ['progressLabel(', '<FileBadge {...badge(f)} size={28} />', 'fileKind({ mime_type: f.mime, original_filename: f.name })', 'fileSize(', 'o.files.map(']);
// MM-7g Б (Л12): вибір фото, знімка й файлу.
const pickSrc = read('src/media/pick.ts');
for (const s of ['launchImageLibraryAsync', 'allowsMultipleSelection: true', 'selectionLimit', 'Compatible', 'requestCameraPermissionsAsync',
  'launchCameraAsync', 'getDocumentAsync', 'copyToCacheDirectory: true', 'pickedName(', 'pickedMime(']) {
  check(`src/media/pick.ts: містить ${s}`, pickSrc.includes(s));
}
check('src/media/pick.ts: без console., MediaLibrary і Paths.document', !/console\.|MediaLibrary|Paths\.document/.test(pickSrc));
check('AttachSheet.tsx, PickedStrip.tsx на місці', ['AttachSheet.tsx', 'PickedStrip.tsx'].every((f) => SCREENS.includes(f)));
has('AttachSheet.tsx', ['Додати', 'Фото чи відео', 'Зняти фото', "'Файл'", 'label="Скасувати"', 'Modal', 'onRequestClose',
  'accessibilityRole="header"', 'animationType="slide"', 'images-outline', 'camera-outline']);
has('PickedStrip.tsx', ['`Прибрати ', 'Можна додати до 10 файлів.', 'Немає доступу до камери. Дозволь його в налаштуваннях телефона.',
  'Відкрити налаштування', 'openSettings', 'close-circle', 'accessibilityRole="button"', 'hitSlop']);
has('ChatScreen.tsx', ['accessibilityLabel="Прикріпити"', '<AttachSheet', '<PickedStrip', 'addPicked(', 'name="attach"', 't.send(draft, picked, replyTo ?',
  'pickMedia(MAX_PICKED - picked.length)']);
const imgPlugin = (JSON.parse(read('app.json')) as { expo: { plugins: unknown[] } }).expo.plugins
  .find((p) => Array.isArray(p) && p[0] === 'expo-image-picker') as [string, Record<string, unknown>] | undefined;
check('app.json: expo-image-picker, microphonePermission = false', imgPlugin?.[1].microphonePermission === false);
check('app.json: photosPermission Л9', imgPlugin?.[1].photosPermission === 'Mediora відкриває фото й відео, щоб надіслати їх у розмову.');
check('app.json: cameraPermission Л9', imgPlugin?.[1].cameraPermission === 'Mediora використовує камеру, щоб зняти фото для розмови.');
check('package.json: expo-image-picker ~58.0.10', deps['expo-image-picker'] === '~58.0.10');
check('package.json: expo-document-picker ~58.0.5', deps['expo-document-picker'] === '~58.0.5');
// MM-7g2 А (Л4): серія, пуш у відкритій розмові, швидке відкриття.
has('ChatScreen.tsx', ['liftToSeriesEnd(', 'useFocusEffect', 'setOpenChat(', 'initialNumToRender']);
has('ChatsScreen.tsx', ['onPressIn', 'prefetchThread(']);
check('ChatsScreen.tsx: onPressIn в обох рядках', (src['ChatsScreen.tsx'].match(/onPressIn=\{\(\) => prefetchThread\(/g) ?? []).length === 2);
const useThreadSrc = read('src/messenger/useThread.ts');
for (const x of ['getThread(', 'putThread(']) check(`useThread.ts: містить ${x}`, useThreadSrc.includes(x));
check('messengerApi.ts: limit=', read('src/messenger/messengerApi.ts').includes('limit='));
check('MessengerProvider.tsx: clearThreads()', read('src/messenger/MessengerProvider.tsx').includes('clearThreads()'));
check('threadCache.ts: без AsyncStorage, expo-file-system, SecureStore', !/AsyncStorage|expo-file-system|SecureStore/.test(read('src/messenger/threadCache.ts')));
check('PushProvider.tsx: hideForOpenChat(', read('src/push/PushProvider.tsx').includes('hideForOpenChat('));
// MM-7g2 Б (Л12): відкрити файл, заставка відео, кеш фото.
const fileShare2 = read('src/media/fileShare.ts');
for (const s of ['openAttachment', 'startActivityAsync(', "'android.intent.action.VIEW'", 'contentUri', 'flags: 1']) {
  check(`fileShare.ts: містить ${s}`, fileShare2.includes(s));
}
check('fileShare.ts: рівно один downloadFileAsync(', (fileShare2.match(/downloadFileAsync\(/g) ?? []).length === 1);
check('fileShare.ts: без console. (Б)', !/console\./.test(fileShare2));
has('MessageBubble.tsx', ['openAttachment(', 'Поділитись ', 'accessibilityHint="Відкрити"', "from 'expo-image'", 'cachePolicy="disk"', 'recyclingKey', 'useVideoPoster(']);
const poster = read('src/media/videoPoster.ts');
for (const s of ['createVideoPlayer(', 'generateThumbnailsAsync(', 'release()', 'posterEligible(']) check(`videoPoster.ts: містить ${s}`, poster.includes(s));
check('videoPoster.ts: без console.', !/console\./.test(poster));
check('package.json: expo-image ~58.0.19', deps['expo-image'] === '~58.0.19');
check('package.json: expo-intent-launcher ~58.0.3', deps['expo-intent-launcher'] === '~58.0.3');
const SRC_ALL = fs.readdirSync(new URL('../src/', import.meta.url), { recursive: true }).filter((f) => /\.tsx?$/.test(f));
check('src: «Відкрити або поділитись» — 0', SRC_ALL.length > 10 && SRC_ALL.every((f) => !read('src/' + f.replace(/\\/g, '/')).includes('Відкрити або поділитись')));

// MM-7h А (Л6): тип файлу плиткою; маршрути дій; ядро дій без RN.
const bubble7h = read('src/screens/MessageBubble.tsx');
const chat7h = read('src/screens/ChatScreen.tsx');
check('MessageBubble.tsx: FileBadge', bubble7h.includes('<FileBadge'));
check('MessageBubble.tsx: «document-outline» — 0', !bubble7h.includes('document-outline'));
check('ChatScreen.tsx: function fileIcon — 0', !chat7h.includes('function fileIcon'));
check('ChatScreen.tsx: FileBadge', chat7h.includes('<FileBadge'));
has('FileBadge.tsx', ['fileColors[kind]', 'importantForAccessibility="no-hide-descendants"', 'color="onAccent"', 'numberOfLines={1}',
  "'musical-notes'", "'document-text'"]);
const api7h = read('src/messenger/messengerApi.ts');
for (const s of ["'PATCH'", "'DELETE'", 'reaction_type', 'encodeURIComponent(', 'from_message_id', 'reply_to_message_id']) {
  check(`messengerApi.ts: містить ${s}`, api7h.includes(s));
}
check('src: reply_excerpt — 0', SRC_ALL.every((f) => !read('src/' + f.replace(/\\/g, '/')).includes('reply_excerpt')));
const core7h = read('src/messenger/actionsCore.ts');
check('actionsCore.ts: без react-native', !core7h.includes('react-native'));
check('actionsCore.ts: без expo', !/['"]expo/.test(core7h));
check('actionsCore.ts: ❤️ escape-послідовністю', core7h.includes("'\\u2764\\uFE0F'"));

// MM-7h Б (Л9): аркуш дій, довге натискання, реакції, відповідь, редагування, копіювання.
has('MessageActions.tsx', ['<Modal', 'onRequestClose', 'REACTIONS', "'Відповісти'", "'Копіювати'", "'Копіювати код'", "'Редагувати'",
  "'Видалити'", "'Позначити непрочитаним'", 'label="Скасувати"', '`Реакція ${g}`', 'accessibilityState={{ selected: mine }}', 'canReact(m)',
  'messageActions(m)', 'minHeight: minTouch', "'arrow-undo-outline'", "'mail-unread-outline'", "c.danger"]);
const bubbleB = read('src/screens/MessageBubble.tsx');
const chatB = read('src/screens/ChatScreen.tsx');
check('MessageBubble.tsx: onLongPress ≥ 4', bubbleB.split('onLongPress={').length - 1 >= 4);
check('MessageBubble.tsx: delayLongPress={350}', bubbleB.includes('delayLongPress={350}'));
for (const s7 of ["'Дії з повідомленням'", "'Поставити реакцію'", "'Прибрати реакцію'", 'onLongPress={hold}', "{ name: 'actions'", '</Pressable>']) {
  check(`MessageBubble.tsx: містить ${s7}`, bubbleB.includes(s7));
}
check('MessageBubble.tsx: пігулки реакцій — не HIDDEN', !/m\.reactions\.length > 0 \? \(\s*<View[^>]*\{\.\.\.HIDDEN\}>/.test(bubbleB));
for (const s7 of ['setStringAsync(', "'Скопійовано'", '`Відповідь: ', "'Скасувати відповідь'", "'Редагування'", "'Скасувати редагування'", "'Зберегти'",
  "'Видалити повідомлення?'", "'Його більше не побачить ніхто в розмові.'", 'Alert.alert(', 'markUnread(', 'router.canGoBack()', "router.replace(taskId !== null ? '/task/' + taskId : '/')",
  '<MessageActions', 'accessibilityLiveRegion="polite"', "import * as Clipboard from 'expo-clipboard'", 'o.reply ?']) {
  check(`ChatScreen.tsx (лише свій файл): містить ${s7}`, chatB.includes(s7));
}
check('ChatScreen.tsx або actionsCore: messageActions( — у аркуші', read('src/screens/MessageActions.tsx').includes('messageActions('));
check('package.json: expo-clipboard ~58.0.4', deps['expo-clipboard'] === '~58.0.4');
check('package.json: рядок "expo-clipboard": "~58.0.4" дослівно', read('package.json').includes('"expo-clipboard": "~58.0.4"'));
check('src: Clipboard / expo-clipboard — лише в ChatScreen.tsx', SRC_ALL.every((f) => {
  const p = f.replace(/\\/g, '/');
  return p === 'screens/ChatScreen.tsx' || !/Clipboard|expo-clipboard/.test(read('src/' + p));
}));

// MM-7h2 А (Л5–Л7): кількість учасників у заголовку, дії з чатом у списку, маршрути керування розмовою.
const chat7h2 = read('src/screens/ChatScreen.tsx');
for (const s of ['useParticipants(', 'membersLabel(', "'/chat-info/'", 'accessibilityHint="Про розмову"', 'accessibilityRole="button"',
  'color="textMuted" numberOfLines={1}>{subtitle}', 'peopleCount(']) {
  check(`ChatScreen.tsx (MM-7h2): містить ${s}`, chat7h2.includes(s));
}
check('ChatScreen.tsx (MM-7h2): ChatTitle — Pressable, не View-header',
  /function ChatTitle[\s\S]*?<Pressable[\s\S]*?accessibilityRole="button"/.test(chat7h2)
  && !chat7h2.includes('<View accessible accessibilityRole="header" accessibilityLabel={title}'));
// MM-9c: розмова — convId (в обговоренні — лише учасником).
check('ChatScreen.tsx (MM-7h2): учасники лише для групи', chat7h2.includes('useParticipants(convId, isGroup)'));
has('ChatsScreen.tsx', ['onLongPress', 'delayLongPress={350}', "'Дії з розмовою'", "{ name: 'actions'", '<ChatActions', 'setPinned(', 'setMuted(',
  'reloadQuiet()', "convError('settings'", 'color="danger" accessibilityLiveRegion="polite"', '4000', 'busy.current', "router.push('/chat-info/'"]);
check('ChatsScreen.tsx: onPressIn у рядку й картці лишився (2)', (src['ChatsScreen.tsx'].match(/onPressIn=\{\(\) => prefetchThread\(/g) ?? []).length === 2);
has('ChatActions.tsx', ["'Закріпити'", "'Відкріпити'", "'Вимкнути звук'", "'Увімкнути звук'", "'Про розмову'", 'label="Скасувати"', '<Modal',
  'onRequestClose', 'chatActions(chat)', "'pin-outline'", "'notifications-off-outline'", "'notifications-outline'", "'information-circle-outline'",
  'accessibilityRole="header"', 'numberOfLines={1}', 'minHeight: minTouch', 'c.scrim']);
const api7h2 = read('src/messenger/messengerApi.ts');
for (const s of ["'PUT'", '/mute', '/pin', '/participants', '/leave', 'users/search?q=', "type: 'direct'", 'user_ids', 'encodeURIComponent(q.trim())']) {
  check(`messengerApi.ts (MM-7h2): містить ${s}`, api7h2.includes(s));
}
check('messengerApi.ts: без /title і /avatar', !api7h2.includes('/title') && !api7h2.includes('/avatar'));
const conv7h2 = read('src/messenger/conversationCore.ts');
check('conversationCore.ts: без react-native', !conv7h2.includes('react-native'));
check('conversationCore.ts: без expo', !/['"]expo/.test(conv7h2));
const part7h2 = read('src/messenger/useParticipants.ts');
for (const s of ['session.authed(', 'gen.current', 'onLive(', "'participants_changed'", "'conversation_updated'", "convError('load'", 'data.id === id']) {
  check(`useParticipants.ts: містить ${s}`, part7h2.includes(s));
}
check('useParticipants.ts: без диска (AsyncStorage / FileSystem / SecureStore)', !/AsyncStorage|FileSystem|SecureStore|putThread/.test(part7h2));
for (const f of ['messenger/conversationCore.ts', 'messenger/useParticipants.ts', 'screens/ChatActions.tsx']) {
  check(`${f}: без console.`, !read('src/' + f).includes('console.'));
}

// MM-7h2 Б (Л8, Л9, Л12): «Про розмову», учасники, пошук людей.
check('маршрут chat-info/[id].tsx на місці', ROUTES.includes('chat-info/[id].tsx'));
hasRoute('chat-info/[id].tsx', ['<ChatInfoScreen', 'useLocalSearchParams', 'Number.isSafeInteger(n) && n > 0']);
hasRoute('_layout.tsx', ['name="chat-info/[id]"', "title: 'Про розмову'"]);
check('_layout.tsx: chat/[id] лишився', route['_layout.tsx'].includes('name="chat/[id]"'));
has('ChatInfoScreen.tsx', ['useParticipants(', 'Switch', '>Сповіщення<', '>Закріпити в списку<', '>Учасники<', '>Додати учасників<', "'це ти'",
  "'асистент'", "'зовнішній'", "'Написати особисто'", "'Прибрати з групи'", "'Вийти з групи?'", "'Повернутись можна, лише якщо тебе знову додадуть.'",
  "'Прибрати ' + p.name + ' з групи?'", "text: 'Прибрати', style: 'destructive'", "text: 'Вийти', style: 'destructive'", "{ text: 'Скасувати', style: 'cancel' }",
  'Alert.alert(', 'openDirect(', 'removeParticipant(', 'leaveConversation(', 'addParticipants(', 'dismissAll(', "router.replace('/')", '<PeoplePicker',
  '>Розмова недоступна.<', 'label="Спробувати ще"', 'value={!muted}', 'value={pinned}', '"person-add-outline"',
  '"exit-outline"', 'color="danger" accessibilityLiveRegion="polite"', '4000', 'size={72}', 'size={40}', 'variant="title"',
  "'Додати (' + n + ')'", "'Додати'", 'title="Додати учасників"', 'canManage && !data.locked', 'data && !data.locked', 'p.is_me || p.is_sofi ? undefined',
  'membersLabel(peopleCount(', 'reloadQuiet()', 'members.reload()', "'chatbubble-outline'", "'person-remove-outline'", 'minHeight: minTouch']);
check('ChatInfoScreen.tsx: «Прибрати з групи» — лише за canManage', /isGroup && canManage \? \[\{ key: 'remove'/.test(src['ChatInfoScreen.tsx']));
has('PeoplePicker.tsx', ['<Modal', 'animationType="slide"', 'onRequestClose', 'placeholder="Пошук людей"', 'accessibilityLabel="Пошук людей"', 'autoFocus',
  '>Введи щонайменше 2 літери.<', '>Нікого не знайдено.<', "'уже в групі'", "'зовнішній'", 'accessibilityRole="checkbox"', '{ disabled: true }',
  '{ checked }', 'searchUsers(', 'setTimeout(', 'clearTimeout(', 'seq.current', 'parseUsers(', "convError('search'", "'checkmark-circle'", "'ellipse-outline'",
  'numberOfLines={2}', 'disabled={n === 0}', 'confirmLabel(n)', 'exclude.has(', 'accessibilityRole="header"', '>Скасувати<', 'minHeight: minTouch']);
check('src: /title і /avatar у маршрутах месенджера — 0', SRC_ALL.every((f) => {
  const s = read('src/' + f.replace(/\\/g, '/'));
  return !/['"]\/title['"]|\/title'|['"]\/avatar['"]|\/avatar'/.test(s);
}));
for (const f of ['screens/ChatInfoScreen.tsx', 'screens/PeoplePicker.tsx']) check(`${f}: без console.`, !read('src/' + f).includes('console.'));
check('app/chat-info/[id].tsx: без console.', !route['chat-info/[id].tsx'].includes('console.'));

// MM-7h3 А (Л4): нова розмова й група.
has('ChatsScreen.tsx', ['accessibilityLabel="Нова розмова"', "'Нова розмова'", '>Нова група<', "'Нова група'", "'Далі (' + n + ')'", "'Далі'",
  '<PeoplePicker', 'single=', '<NewGroupSheet', 'openDirect(', 'reloadQuiet()', 'parseOpened(', "convError('open'", '"create-outline"',
  '"people-outline"', 'color={c.onAccent}', 'paddingBottom: FAB', "router.push('/chat/' + id)"]);
check('ChatsScreen.tsx: заголовок — зі списку (reloadQuiet перед переходом)',
  /await reloadQuiet\(\);[\s\S]{0,80}router\.push\('\/chat\/' \+ id\)/.test(src['ChatsScreen.tsx']));
has('NewGroupSheet.tsx', ['>Нова група<', 'placeholder="Назва групи"', 'accessibilityLabel="Назва групи"', "'Учасники: '", 'label="Створити"',
  'label="Скасувати"', 'variant="secondary"', 'uuidV4(', 'createGroup(', '<Modal', 'onRequestClose', 'autoFocus', 'maxLength={100}',
  'numberOfLines={3}', "disabled={name === ''}", 'title.trim()', 'useKeyboardInset(', 'key.current', 'parseOpened(', "convError('create'"]);
check('NewGroupSheet.tsx: ключ — один на відкриття (useRef)', /useRef<string>\(uuidV4\(\)\)/.test(src['NewGroupSheet.tsx']));
check('NewGroupSheet.tsx: без console.', !src['NewGroupSheet.tsx'].includes('console.'));
check('messengerApi.ts: createGroup — type group, client_key', /type: 'group', title, user_ids: \[\.\.\.userIds\], client_key: clientKey/
  .test(read('src/messenger/messengerApi.ts')));
has('PeoplePicker.tsx', ['single', 'lead', '{lead}', 'onConfirm([u.user_id], [u])', '[...picked.values()]', 'if (busy) return;', '<ActivityIndicator color={c.accent} />']);
has('ChatInfoScreen.tsx', ['parseOpened(raw)', 'await reloadQuiet();']);

// MM-7h3 Б (Л7): пошук повідомлень.
check('маршрут search.tsx на місці', ROUTES.includes('search.tsx'));
hasRoute('search.tsx', ['<SearchScreen', 'useLocalSearchParams', 'Number.isSafeInteger(n) && n > 0']);
hasRoute('_layout.tsx', ['name="search"', "title: 'Пошук'"]);
check('app/search.tsx: без console.', !route['search.tsx'].includes('console.'));
has('SearchScreen.tsx', ['placeholder="Пошук повідомлень"', 'accessibilityLabel="Пошук повідомлень"', 'returnKeyType="search"', 'autoFocus',
  '>Введи щонайменше 3 знаки.<', '>Нічого не знайдено.<', "'Не вдалося знайти повідомлення.'", '"Немає зв\'язку."', 'label="Спробувати ще"',
  "'Пошук: '", "'Пошук'", 'resultTitle(', 'searchMessages(', 'snippet(', 'searchText(', 'mergeResults(', 'onEndReached', "'?m='",
  'MIN_QUERY', 'PAUSE = 400', 'LIMIT = 30', 'seq.current', 'paging.current', 'color="accentText"', 'numberOfLines={2}', 'size={40}',
  'timeLabel(', '<Stack.Screen options={{ title }} />', 'minHeight: minTouch', "join('. ')"]);
check('SearchScreen.tsx: без console.', !src['SearchScreen.tsx'].includes('console.'));
check('SearchScreen.tsx: без запису на диск', !/expo-file-system|AsyncStorage|SecureStore|threadCache/.test(src['SearchScreen.tsx']));
has('ChatsScreen.tsx', ['accessibilityLabel="Пошук повідомлень"', "router.push('/search')", '"search"', 'size={22}']);
has('ChatInfoScreen.tsx', ['accessibilityLabel="Пошук у розмові"', '>Пошук у розмові<', "'/search?c='", '"search-outline"']);
const searchCore = read('src/messenger/searchCore.ts');
check('searchCore.ts: без react-native', !searchCore.includes('react-native'));
check('searchCore.ts: без expo', !/['"]@?expo/.test(searchCore));
check('searchCore.ts: імпорти — лише richText / threadCore / messengerCore',
  (searchCore.match(/from '[^']+'/g) ?? []).every((s) => /^from '\.\/(richText|threadCore|messengerCore)\.ts'$/.test(s)));
// MM-7h3 В (Л9): перехід до повідомлення (src['ChatScreen.tsx'] містить і MessageBubble.tsx).
hasRoute('chat/[id].tsx', ['<ChatScreen', 'useLocalSearchParams', 'm?: string', 'focusId', 'Number.isSafeInteger(n) && n > 0']);
const chatOnly = read('src/screens/ChatScreen.tsx');
for (const s of ['reveal(', 'scrollToIndex(', 'onScrollToIndexFailed', 'viewPosition: 0.5', 'averageItemLength * info.index', '300', '2000',
  "'Повідомлення далеко в історії — прокрути вгору, щоб його знайти.'", "'Повідомлення недоступне.'", 'onQuote={jumpTo}', 'focused.current === focusId',
  'highlight={']) check(`ChatScreen.tsx: містить ${s}`, chatOnly.includes(s));
for (const s of ['reveal(messageId: number)', 'REVEAL_PAGES = 10', 'REVEAL_LIMIT = 100', 'olderPage(REVEAL_LIMIT)', 'revealing.current', "return 'gone'", "return 'far'"]) {
  check(`useThread.ts: містить ${s}`, useThreadSrc.includes(s));
}
check('useThread.ts: getMessages( — не більше, ніж на 822ed81 (3)', (useThreadSrc.match(/getMessages\(/g) ?? []).length <= 3);
check('useThread.ts: loadOlder — через olderPage', /const loadOlder = useCallback\(\(\) => \{ void olderPage\(\); \}/.test(useThreadSrc));
const bubble = read('src/screens/MessageBubble.tsx');
for (const s of ['onQuote', 'accessibilityHint="Перейти до повідомлення"', "label: 'Перейти до повідомлення'", '`Відповідь на ${m.reply.author', 'highlight',
  'c.accentPressed', 'onLongPress={hold}']) check(`MessageBubble.tsx: містить ${s}`, bubble.includes(s));
check('MessageBubble.tsx: цитата — Pressable без HIDDEN', /\{m\.reply \? \(\s*<Pressable/.test(bubble));
check('messengerApi.ts: searchMessages — encodeURIComponent(q.trim())',
  /messages\/search\?q=' \+ encodeURIComponent\(q\.trim\(\)\)/.test(read('src/messenger/messengerApi.ts')));

// MM-7h4 А (Л13, Л14): зовнішній не кличе закритих маршрутів — кожне входження під `!external` у межах `back` рядків вище.
function guarded(file: string, text: string, needle: string, back: number): void {
  const lines = text.split('\n');
  const at = lines.map((l, i) => (l.includes(needle) ? i : -1)).filter((i) => i >= 0);
  check(`${file}: ${needle} є`, at.length > 0);
  for (const i of at) {
    check(`${file}:${i + 1}: ${needle} — під !external`, lines.slice(Math.max(0, i - back), i + 1).some((l) => l.includes('!external')));
  }
}
check('useThread.ts: isExternal(', useThreadSrc.includes('isExternal(auth.user)'));
// MM-7h9 (Л8): пошук і read-state зовнішньому відкрито (§5.14.7) — НЕ під !external; решта Р60 — як було.
function open(file: string, text: string, needle: string, back: number): void {
  const lines = text.split('\n');
  const at = lines.map((l, i) => (l.includes(needle) ? i : -1)).filter((i) => i >= 0);
  check(`${file}: ${needle} є`, at.length > 0);
  for (const i of at) {
    check(`${file}:${i + 1}: ${needle} — НЕ під !external`, !lines.slice(Math.max(0, i - back), i + 1).some((l) => l.includes('!external')));
  }
}
check('useThread.ts: getReadState( — рівно 2', (useThreadSrc.match(/getReadState\(t/g) ?? []).length === 2);
open('useThread.ts', useThreadSrc, 'getReadState(t', 3);
check('useThread.ts: без !external', !useThreadSrc.includes('!external'));
check('useThread.ts: receiptsMode(rs, external)', useThreadSrc.includes('receiptsMode(rs, external)'));
check('useThread.ts: catchUp(true) — фон і resync', (useThreadSrc.match(/catchUpRef\.current\(true\)/g) ?? []).length === 2);
const chatsSrc = read('src/screens/ChatsScreen.tsx');
check('ChatsScreen.tsx: isExternal(', chatsSrc.includes('isExternal(auth.user)'));
open('ChatsScreen.tsx', chatsSrc, 'accessibilityLabel="Пошук повідомлень"', 3);
guarded('ChatsScreen.tsx', chatsSrc, 'accessibilityLabel="Нова група"', 1);
const infoSrc = read('src/screens/ChatInfoScreen.tsx');
check('ChatInfoScreen.tsx: isExternal(', infoSrc.includes('isExternal(auth.user)'));
open('ChatInfoScreen.tsx', infoSrc, 'accessibilityLabel="Пошук у розмові"', 3);
guarded('ChatInfoScreen.tsx', infoSrc, 'accessibilityLabel="Додати учасників"', 1);
guarded('ChatInfoScreen.tsx', infoSrc, 'accessibilityLabel="Вийти з групи"', 1);
guarded('ChatInfoScreen.tsx', infoSrc, "label: 'Прибрати з групи'", 0);
hasRoute('search.tsx', ["from 'expo-router'"]);
check('app/search.tsx: без <Redirect і isExternal', !route['search.tsx'].includes('<Redirect') && !route['search.tsx'].includes('isExternal'));
{
  // MM-7h9 (Л4, Л6): «Переглянули» — лише через viewedLabel; count — без аватарів і аркуша.
  const chatS = read('src/screens/ChatScreen.tsx');
  const mbS = read('src/screens/MessageBubble.tsx');
  check('ChatScreen.tsx / MessageBubble.tsx: без літерала «Переглянули»', !chatS.includes('Переглянули') && !mbS.includes('Переглянули'));
  check('MessageBubble.tsx: viewedLabel(n)', mbS.includes('viewedLabel(n)'));
  check('ChatScreen.tsx: heads лише в names', chatS.includes("item.kind === 'msg' && names ? heads.get("));
  check('ChatScreen.tsx: viewed лише в count', chatS.includes("item.kind === 'msg' && !readOnly && t.receipts === 'count' ? heads.get(item.m.id)?.length"));
  check('ChatScreen.tsx: аркуш «Прочитали» лише в names', chatS.includes('sheet !== null && t.reads && names ?'));
  check('ChatScreen.tsx: onHeads лише в names', chatS.includes('onHeads={names ?'));
}
{
  const all = fs.readdirSync(new URL('../src/', import.meta.url), { recursive: true }).map((f) => 'src/' + f.replace(/\\/g, '/'))
    .filter((f) => /\.tsx?$/.test(f) && f !== 'src/auth/session.ts').map((f) => [f, read(f)] as const)
    .concat(ROUTES.map((f) => ['app/' + f, route[f]] as const));
  const bad = all.filter(([, t]) => t.includes("=== 'external'")).map(([f]) => f);
  check(`=== 'external' лише в session.ts (поза ним: ${bad.join(', ') || 'немає'})`, bad.length === 0);
  check('session.ts: isExternal — рівно kind === external',
    read('src/auth/session.ts').includes("return user?.kind === 'external';"));
}

// MM-7h4 Б (Л3–Л5): відкриття на межі «Нові повідомлення».
{
  const chat = read('src/screens/ChatScreen.tsx');
  // MM-7h7: дотик людини — через onDrag (dragged.current = true і зупинка утримання).
  for (const s of ['const LAND_VIEW_POSITION = 1;', 'onScrollBeginDrag={onDrag}', 'dragged.current = true;', 't.landing', "it.kind === 'new'",
    'viewPosition: LAND_VIEW_POSITION', 'focusId !== null || dragged.current', 'landed.current === l.key', 'lastScroll.current']) {
    check(`ChatScreen.tsx: містить ${s}`, chat.includes(s));
  }
  check('ChatScreen.tsx: повтор прокрутки — з параметрами останнього запиту', /scrollToIndex\(\{ index: info\.index, \.\.\.opts \}\)/.test(chat));
  check('ChatScreen.tsx: жорсткого viewPosition 0.5 у повторі немає', !/index: info\.index, animated: true, viewPosition: 0\.5/.test(chat));
  const ut = read('src/messenger/useThread.ts');
  for (const s of ['landing', 'firstUnreadId(', 'needsOlder(', 'hold.current = true', 'if (!fresh.current || hold.current) return;',
    "key: 'c' + g", "key: 'f' + g", 'olderRef.current(REVEAL_LIMIT)', 'marked.current = { id, upTo: border }',
    'putThread(id, { messages: s.messages, lastReadId, hasMore: s.hasMore })', 'messageId - 1']) {
    check(`useThread.ts: містить ${s}`, ut.includes(s));
  }
  check('useThread.ts: getMessages( — рівно 3', (ut.match(/getMessages\(/g) ?? []).length === 3);
}

// MM-7h4 В (Л8, Л9): прочитано лише побачене.
{
  const chat = read('src/screens/ChatScreen.tsx');
  for (const s of ['onViewableItemsChanged={onViewableItemsChanged}', 'viewabilityConfig={viewabilityConfig}',
    'useRef({ itemVisiblePercentThreshold: 50, minimumViewTime: 250 }).current', 'const onViewableItemsChanged = useRef(',
    'seenNow.current = t.seen;', 'seenNow.current(max)', 'seenMax(', "it.kind === 'msg' ? [it.m.id]"]) {
    check(`ChatScreen.tsx: містить ${s}`, chat.includes(s));
  }
  const ut = read('src/messenger/useThread.ts');
  for (const s of ['readTop(messages, seenRef.current)', 'seenRef.current = Math.max(seenRef.current, maxVisibleId)', 'seenRef.current = 0',
    "AppState.currentState === 'active') mark(id, stateRef.current.messages", 'markReadLocal(cid, top, top >= (maxId(messages) ?? 0))',
    'void reloadListRef.current()']) {
    check(`useThread.ts: містить ${s}`, ut.includes(s));
  }
  check('useThread.ts: mark не бере maxId як курсор', !ut.includes('const top = maxId(messages);'));
  const prov = read('src/messenger/MessengerProvider.tsx');
  check('MessengerProvider.tsx: readLocal(', prov.includes('readLocal(c, upTo, all)'));
  check('MessengerProvider.tsx: «@ тебе» — лише при all', prov.includes('if (!all) return;'));
}

// MM-7h5 А (Л3, Л4): «Переслати».
{
  const fwd = read('src/screens/ForwardSheet.tsx');
  for (const x of ['Переслати', 'Пошук розмов', 'Нічого не знайдено.', 'Цю розмову бачать люди клієнта', 'Переслати повідомлення сюди?',
    'uuidV4(', 'forwardMessage(', 'forwardTargets(', 'getSofiUserId(', 'Modal', 'onRequestClose', "onDone('Переслано')",
    'keys.current.get(target.id)', 'void send(target, true)', 'if (busy.current) return;']) {
    check(`ForwardSheet.tsx: містить ${x}`, fwd.includes(x));
  }
  check('ForwardSheet.tsx: uuidV4( — рівно 1 (ключ на ціль)', (fwd.match(/uuidV4\(/g) ?? []).length === 1);
  check('MessageActions.tsx: «Переслати»', read('src/screens/MessageActions.tsx').includes("forward: { icon: 'arrow-redo-outline', label: 'Переслати' }"));
  const api = read('src/messenger/messengerApi.ts');
  for (const x of ['/forward', 'client_key: clientKey', 'confirm_external: true', '/sofi/status', '/sofi/client-dm']) {
    check(`messengerApi.ts: містить ${x}`, api.includes(x));
  }
  const chat = read('src/screens/ChatScreen.tsx');
  check('ChatScreen.tsx: <ForwardSheet', chat.includes('<ForwardSheet') && chat.includes("a === 'forward'"));
}

// MM-7h5 Б (Л5, Л6): хто поставив реакцію.
{
  const rs = read('src/screens/ReactionsSheet.tsx');
  for (const x of ['`Усі ${total}`', 'Не вдалося завантажити.', 'Нікого немає.', 'Спробувати ще', 'reactionUsers(', 'Modal', 'onRequestClose',
    'allReactors(', 'accessibilityRole="tab"', 'useMedioraImage(u.avatar_url)']) {
    check(`ReactionsSheet.tsx: містить ${x}`, rs.includes(x));
  }
  check('ReactionsSheet.tsx: запити не залежать від вкладки', !/\[[^\]]*\btab\b[^\]]*attempt\]|attempt, tab\]/.test(rs));
  const mb = read('src/screens/MessageBubble.tsx');
  check('MessageBubble.tsx: onReactors на довге натискання пігулки', mb.includes('onLongPress={onReactors ? () => onReactors(m, r.glyph) : undefined}'));
  check('MessageBubble.tsx: тап по пігулці — реакція', mb.includes('onPress={() => onReact?.(m, r.glyph)}'));
  check('MessageBubble.tsx: «Довге натискання — хто поставив» лише з onReactors', mb.includes("(onReactors ? '. Довге натискання — хто поставив' : '')"));
  const chat = read('src/screens/ChatScreen.tsx');
  check('ChatScreen.tsx: onReactors лише під !external', chat.includes('onReactors={!external && !readOnly ? (m, glyph) => setReactorsFor({ m, glyph }) : undefined}'));
  check('ChatScreen.tsx: ReactionsSheet лише під !external', chat.includes('{reactorsFor && !external ? ('));
  check('ChatScreen.tsx: external — isExternal(auth.user)', chat.includes("const external = auth.kind === 'signedIn' && isExternal(auth.user);"));
  const api = read('src/messenger/messengerApi.ts');
  check('messengerApi.ts: reactionUsers — encodeURIComponent(glyph) і /users', api.includes("encodeURIComponent(glyph) + '/users'"));
}

// MM-7h5 В (Л7–Л9): медіа, файли й посилання розмови.
{
  const r = read('app/chat-shared/[id].tsx');
  check('app/chat-shared/[id].tsx: SharedScreen, useLocalSearchParams', r.includes('SharedScreen') && r.includes('useLocalSearchParams'));
  const lay = read('app/_layout.tsx');
  check('app/_layout.tsx: chat-shared/[id] з заголовком «Медіа й файли»', lay.includes('name="chat-shared/[id]"') && lay.includes("title: 'Медіа й файли'"));
  const sh = read('src/screens/SharedScreen.tsx');
  for (const x of ["'Медіа'", "'Файли'", "'Посилання'", 'Пошук за назвою файлу', 'Пошук у посиланнях', 'Фото й відео тут ще немає.',
    'Файлів тут ще немає.', 'Посилань тут ще немає.', 'Нічого не знайдено.', 'До повідомлення', 'Поділитись', 'Не вдалося відкрити файл.',
    'getShared(', 'numColumns={3}', 'PhotoViewer', 'openAttachment(', "'?m='", 'onEndReached', 'maxLength={100}', 'accessibilityRole="tab"',
    'my !== gen.current', 'loadingMore.current', 'useMedioraImage(video ? null : attachmentPath(f.id, true))', 'linkRows(', 'groupByMonth(',
    'mediaPlan(', 'isVideoItem(', 'useVideoPoster(', 'play-circle', 'Відео: ', 'c.scrim', 'plan.at.get(item.f.id)', 'photos={plan.viewer}']) {
    check(`SharedScreen.tsx: містить ${x}`, sh.includes(x));
  }
  check('SharedScreen.tsx: без «Картинок тут ще немає.»', !sh.includes('Картинок тут ще немає.'));
  check("SharedScreen.tsx: без 'white' / 'black' / rgb(", !/'white'|'black'|rgb\(/.test(sh));
  check('SharedScreen.tsx: без AsyncStorage / SecureStore / expo-file-system', !/AsyncStorage|SecureStore|expo-file-system/.test(sh));
  const info = read('src/screens/ChatInfoScreen.tsx');
  for (const x of ["'Медіа'", "'Файли'", "'Посилання'", "'/chat-shared/'", 'images-outline', 'document-outline', 'link-outline']) {
    check(`ChatInfoScreen.tsx: містить ${x}`, info.includes(x));
  }
  const core = read('src/messenger/sharedCore.ts');
  check('sharedCore.ts: без react-native, expo', !/from '(react-native|expo)/.test(core) && (core.match(/^import /gm) ?? []).length === 3);
  check('messengerApi.ts: /shared?kind=', read('src/messenger/messengerApi.ts').includes("'/shared?kind=' + kind"));
}

// MM-7h7 А (Л2–Л5): правки приймання MM-7h4–MM-7h6.
{
  const rs = read('src/screens/ReactionsSheet.tsx');
  check("ReactionsSheet.tsx: fill — justifyContent: 'flex-end' (аркуш знизу)", rs.includes("fill: { flex: 1, justifyContent: 'flex-end' }"));
  const fwd = read('src/screens/ForwardSheet.tsx');
  check('ForwardSheet.tsx: зовнішньому на external_confirm_required — повтор з true без Alert',
    /external_confirm_required' && !confirmExternal\) \{[\s\S]{0,200}if \(external\) \{ void send\(target, true\); return; \}\s*Alert\.alert\('Цю розмову бачать люди клієнта'/.test(fwd));
  const sh = read('src/screens/SharedScreen.tsx');
  // MM-7h8: сторінка несе ключ пари, показ — через view (пам'ять екрана).
  for (const s of ["status: 'ready'; kind: SharedKind;", "{ status: 'ready', kind: k, key, items", 'data.kind !== kind', 'd.kind === own',
    "view.status === 'loading' || stale"]) {
    check(`SharedScreen.tsx: містить ${s}`, sh.includes(s));
  }
  const chat = read('src/screens/ChatScreen.tsx');
  for (const s of ['onContentSizeChange={onContentSize}', 'onScrollBeginDrag={onDrag}', 'landHold(', "holdStep({ type: 'drag' })",
    "holdStep({ type: 'stop' })", 'failTries.current >= LAND_HOLD_FIXES', '}, 150);', "scrollMode.current = 'jump'"]) {
    check(`ChatScreen.tsx: містить ${s}`, chat.includes(s));
  }
}

// MM-7h7 Б (Л6–Л8): згадки в полі вводу.
{
  const chat = read('src/screens/ChatScreen.tsx');
  for (const s of ['mentionQuery(', 'mentionCandidates(', 'Нікого не знайдено.', 'Згадати: ', 'applyMention(', 'onSelectionChange=', 'selection={sel}',
    'isGroup && members.data ? mentionQuery(draft, caret) : null', 'const sofiOn = isGroup && !external && !task && sofiId !== null;',
    'if (!isGroup || external || task || sofiAsked.current) return undefined;', 'if (m.id !== null) setChosen(',
    "t.send(draft, picked, replyTo ? { id: replyTo.id, ...replyPreview(replyTo) } : null, chosen)", 't.edit(target.id, draft, chosen)',
    "const clearDraft = () => { setDraft(''); setChosen({}); };", 'minHeight: minTouch', 'maxHeight: minTouch * 5']) {
    check(`ChatScreen.tsx: містить ${s}`, chat.includes(s));
  }
  check("ChatScreen.tsx: без 'white' / 'black' / rgb(", !/'white'|'black'|rgb\(/.test(chat));
  const ut = read('src/messenger/useThread.ts');
  for (const s of ['const wire = wireBody(body, chosen);', 'attempt(key, wire, list', 'attempt(key, o.wire, o.files',
    'restoreMentions(trimmed, { ...m.mentions, ...chosen })']) {
    check(`useThread.ts: містить ${s}`, ut.includes(s));
  }
  check('useThread.ts: повтор не шле o.body', !ut.includes('attempt(key, o.body'));
  check('sendCore.ts: Outgoing.wire', read('src/messenger/sendCore.ts').includes('  wire: string;'));
}

// MM-7h8 (Л3–Л4): «Посилання» швидше; реакції й «прочитали» одним рядком.
{
  const sh = read('src/screens/SharedScreen.tsx');
  // MM-8c (Л6): пам'ять пар — у threadCache (ключ з розмовою) замість useRef(new Map()).
  for (const s of ['const pairKey = (cid: number | null, k: SharedKind, query: string) => `${cid ?? 0}\\n${k}\\n${query}`;',
    'const curKey = pairKey(conversationId, kind, eff);', 'cachedShared<Ready>(key)', 'putShared(r.key, r)', 'const PAUSE = 400;', 'const LINKS_LIMIT = 30;',
    "(k === 'links' ? LINKS_LIMIT : LIMIT)", 'const MIN_QUERY = 2;', 'query.length >= MIN_QUERY ? query : \'\'',
    '<ActivityIndicator size="small"', 'onScrollBeginDrag={onDrag}', 'if (!scrolled.current) { missed.current = true; return; }',
    'd.key === ownKey', 'data.key !== curKey', 'firstPending.current', 'if (my === gen.current && !hit)']) {
    check(`SharedScreen.tsx (7h8): містить ${s}`, sh.includes(s));
  }
  check('SharedScreen.tsx: тонкий індикатор — над списком', sh.indexOf('<ActivityIndicator size="small"') < sh.indexOf('<View style={styles.fill}>{body}</View>'));
  check('SharedScreen.tsx: onScrollBeginDrag на трьох списках', sh.split('onScrollBeginDrag={onDrag}').length - 1 === 3);
  check('SharedScreen.tsx: заміри — лише під __DEV__ (4 рядки)', sh.split('console.').length - 1 === 4 && sh.split(DEV_LOG).length - 1 === 4);
  check('SharedScreen.tsx: заміри без тексту запиту', !/\[shared\][^`]*\$\{qq\}/.test(sh) && !/\[shared\][^`]*\$\{query\}/.test(sh));
  check('SharedScreen.tsx: без «LIMIT = 50» для посилань у getShared', !sh.includes('limit: LIMIT }'));
  const mb = read('src/screens/MessageBubble.tsx');
  const row = mb.indexOf('styles.under, indent');
  const heads = mb.indexOf('<Heads ');
  const pills = mb.indexOf('m.reactions.map(');
  check('MessageBubble.tsx: один <Heads', mb.split('<Heads ').length - 1 === 1);
  check('MessageBubble.tsx: Heads і реакції в одному рядку (реакції, потім Heads)', row > 0 && row < pills && pills < heads);
  check('MessageBubble.tsx: рядок лише з реакціями чи «прочитали»', mb.includes('{m.reactions.length > 0 || (heads && heads.length > 0) || (viewed ?? 0) > 0 ? ('));
  check('MessageBubble.tsx: Heads притиснуто вправо', mb.includes('<Heads heads={heads} style={styles.push}') && mb.includes("push: { marginLeft: 'auto' }"));
  check('MessageBubble.tsx: Heads не окремим рядком з indent', !mb.includes('<Heads heads={heads} style={indent}'));
  check('MessageBubble.tsx: реакції стискаються', mb.includes('styles.wrap, styles.shrink'));
}

// MM-8a (Л6, Л7, Л8, Л11): вкладка «Сповіщення».
{
  const np = read('src/notifications/NotificationsProvider.tsx');
  const body = np.slice(np.indexOf('export function NotificationsProvider'));
  // Кожен виклик /attention* — лише через attn((t) => …), а attn відмовляє зовнішньому без запиту.
  for (const fn of ['getAttention', 'getAttentionCounts', 'postSeenBatch', 'postOpened']) {
    const calls = body.split(fn + '(').length - 1;
    const guarded = body.split('attn((t) => ' + fn + '(').length - 1;
    check(`NotificationsProvider.tsx: ${fn} — є виклик`, calls > 0);
    check(`NotificationsProvider.tsx: ${fn} — кожен виклик через attn (!external) (${guarded}/${calls})`, calls > 0 && calls === guarded);
  }
  const attnAt = body.indexOf('const attn = useCallback(');
  const attnBody = body.slice(attnAt, body.indexOf('}, [session]);', attnAt));
  check('NotificationsProvider.tsx: attn — гард зовнішнього до запиту',
    attnAt > 0 && attnBody.indexOf('if (externalRef.current || forbiddenRef.current) return Promise.reject(') >= 0 &&
    attnBody.indexOf('if (externalRef.current') < attnBody.indexOf('session.authed('));
  check('NotificationsProvider.tsx: externalRef за isExternal', np.includes('isExternal(state.user)') && np.includes('externalRef.current = external;'));
  check('NotificationsProvider.tsx: noteVisible — гард зовнішнього', /const noteVisible = useCallback\(\(rows[^]*?if \(externalRef\.current \|\|/.test(np));
  check('NotificationsProvider.tsx: «не частіше раз на 30 с»', np.includes('const LIST_MS = 30000;') && np.includes('const COUNTS_MS = 30000;'));
  check('NotificationsProvider.tsx: пакет ≤ 200 і ≥ 1 с', np.includes('const BATCH_MS = 1000;') && np.split('.slice(0, 200)').length - 1 === 2);
  check('NotificationsProvider.tsx: пакети лише на передньому плані', np.split("AppState.currentState !== 'active'").length - 1 >= 4);
  check('NotificationsProvider.tsx: тихий «розібрано» → лічильник', np.includes("ev.type === 'push_attention_read'"));
  check('NotificationsProvider.tsx: без Bearer', !/Bearer|Authorization/.test(np));
  const ns = src['NotificationsScreen.tsx'] ?? '';
  for (const s of ['Чекають на тебе', 'Нове', 'Побачене сьогодні', 'Відкладене']) {
    check(`notifyCore.ts: секція «${s}»`, read('src/notifications/notifyCore.ts').includes(`'${s}'`));
  }
  for (const s of ['Усе розібрано. Ніщо на тебе не чекає', 'Поки що немає сповіщень.', '>Прочитати все<', 'accessibilityLabel="Позначити переглянутим"',
    "'потрібна дія'", 'Не вдалося завантажити сповіщення.', "\"Немає зв'язку. Показуємо те, що вже завантажено.\"",
    "'Не вдалося оновити. Показуємо те, що вже завантажено.'", 'onViewableItemsChanged={onViewableItemsChanged}',
    'itemVisiblePercentThreshold: 50, minimumViewTime: 250', 'useFocusEffect(', '<TabHeader title="Сповіщення">', 'useMedioraImage(',
    'onScrollBeginDrag=', 'if (scrolled.current) n.loadMore();', 'c.danger', 'minHeight: minTouch']) {
    check(`NotificationsScreen.tsx: містить ${s}`, ns.includes(s));
  }
  check('NotificationsScreen.tsx: «Прочитати все» лише з непрочитаним', /\{hasUnread \? \([^]*?>Прочитати все</.test(ns));
  check('NotificationsScreen.tsx: без прямих викликів API', !ns.includes('notifyApi') && !ns.includes('session.authed'));
  check('notifyCore.ts: «відкладено до»', read('src/notifications/notifyCore.ts').includes('`відкладено до ${when}, ${time}`'));
  const tl = route['(tabs)/_layout.tsx'];
  for (const s of ['useNotifications()', 'badgeText(badge.count)', '`Сповіщення, потрібна дія: ${badge.count}`', "'Сповіщення, є нове'",
    "t.name === 'notifications' ? notes", 'c.badge']) {
    check(`app/(tabs)/_layout.tsx: містить ${s}`, tl.includes(s));
  }
  check('app/_layout.tsx: NotificationsProvider всередині MessengerProvider',
    route['_layout.tsx'].indexOf('<MessengerProvider>') < route['_layout.tsx'].indexOf('<NotificationsProvider>') &&
    route['_layout.tsx'].indexOf('</NotificationsProvider>') < route['_layout.tsx'].indexOf('</MessengerProvider>'));
  const api = read('src/notifications/notifyApi.ts');
  const paths = api.match(/BASE \+ '[^']*'|\$\{BASE\}\/[^`?$]*/g) ?? [];
  // MM-8b: +7 маршрутів (сторінки й дії; id у шляху — encodeURIComponent).
  // MM-9b: +1 — notifications/read-subject (§5.12.4).
  // MM-9c: +1 — attention/discussion-opened (§5.12.4).
  check(`notifyApi.ts: лише маршрути контракту (${paths.length})`, paths.length === 18 && paths.every((p) => /\/(attention|attention\/|attention\/counts|attention\/seen-batch|attention\/opened|attention\/discussion-opened|attention\/mute|attention\/unmute|notifications|notifications\/unread-count|notifications\/|notifications\/read-batch|notifications\/read-all|notifications\/read-subject)$/.test(p.replace(/'$/, ''))));
  check('notifyApi.ts: id у шляху — encodeURIComponent', api.includes('/notifications/${encodeURIComponent(id)}/read'));
  for (const s of ['done', 'ack', 'snooze', 'unsnooze']) {
    check(`notifyApi.ts: /attention/:id/${s} — encodeURIComponent`, api.includes('`${BASE}/attention/${encodeURIComponent(id)}/' + s + '`'));
  }
  check('notifyApi.ts: сторінки view=done|activity з before', api.includes('`${BASE}/attention?view=${view}${q}`') && api.includes("view: 'done' | 'activity'"));
}

// MM-8b (Л4, Л5, Л6, Л9): дії рядка, «Розібране» / «Активність», реальний час.
{
  const np = read('src/notifications/NotificationsProvider.tsx');
  const body = np.slice(np.indexOf('export function NotificationsProvider'));
  for (const fn of ['getAttentionPage', 'postDone', 'postAck', 'postSnooze', 'postUnsnooze', 'postMute', 'postUnmute']) {
    const calls = body.split(fn + '(').length - 1;
    const guarded = body.split('attn((t) => ' + fn + '(').length - 1;
    check(`NotificationsProvider.tsx: ${fn} — є виклик`, calls > 0);
    check(`NotificationsProvider.tsx: ${fn} — кожен виклик через attn (!external) (${guarded}/${calls})`, calls > 0 && calls === guarded);
  }
  const actAt = body.indexOf('const act = useCallback(');
  const actBody = body.slice(actAt, body.indexOf('}, [attn, loadList, loadCounts, showActionMsg]);', actAt));
  check('NotificationsProvider.tsx: act — гард зовнішнього першим', actAt > 0 && actBody.indexOf("if (externalRef.current || modeRef.current !== 'attention'") > 0
    && actBody.indexOf('if (externalRef.current') < actBody.indexOf('attn('));
  check('NotificationsProvider.tsx: act — retry409 і повернення при відмові', actBody.includes('retry409(call)') && actBody.includes('(cur === optimistic ? before : cur)') && actBody.includes('actionError('));
  check('NotificationsProvider.tsx: act — повтор лише без дубля (actBusy)', actBody.includes('if (actBusy.current.has(row.id)) return;'));
  check('NotificationsProvider.tsx: retry409 — лише concurrent_update', np.includes("e.status === 409 && e.code === 'concurrent_update'"));
  check('NotificationsProvider.tsx: реальний час 500 мс / 2 с', np.includes('const LIVE_COUNTS_MS = 500;') && np.includes('const LIVE_LIST_MS = 2000;'));
  check('NotificationsProvider.tsx: смужка 3 с', np.includes('const ACTION_MSG_MS = 3000;'));
  check('NotificationsProvider.tsx: attention_changed — лише не зовнішньому', np.includes("kind === 'sections' && !externalRef.current && modeRef.current === 'attention'"));
  check('NotificationsProvider.tsx: markAllSeen — гард зовнішнього і черга seen', /const markAllSeen = useCallback\(\(\) => \{[^]*?if \(externalRef\.current \|\|[^]*?q\.pending\.add\(/.test(np));
  check('NotificationsProvider.tsx: setView / loadPage — гард зовнішнього', /const loadPage = useCallback\([^]*?externalRef\.current/.test(np) && /const setView = useCallback\([^]*?if \(externalRef\.current/.test(np));
  check('NotificationsProvider.tsx: сторінки без AsyncStorage / диска', !/AsyncStorage|FileSystem|SecureStore/.test(np));
  const ns = src['NotificationsScreen.tsx'] ?? '';
  const aa = src['AttentionActions.tsx'] ?? '';
  const core = read('src/notifications/notifyCore.ts');
  const all = ns + aa + core;
  for (const s of ['Актуальне', 'Розібране', 'Активність', 'Відкрити', 'Готово', 'Зрозуміло', 'Відкласти', 'Повернути зараз', 'Змінити час', 'Не стежити',
    'Стежити знову', 'Позначити все прочитаним', 'Через 3 години', 'Завтра о 9:00', 'У понеділок о 9:00', 'Обрати дату й час…', 'Сьогодні', 'Завтра',
    "label: 'Дії'", 'Розібрано: ${doneAt}', 'Розібраного за 90 днів немає', 'Активності за 90 днів немає']) {
    check(`Сповіщення MM-8b: текст ${s}`, all.includes(s));
  }
  check('NotificationsScreen.tsx: ReanimatedSwipeable з gesture-handler', ns.includes("from 'react-native-gesture-handler/ReanimatedSwipeable'") && ns.includes('<ReanimatedSwipeable'));
  check('NotificationsScreen.tsx: свайп — лише доведений до кінця', ns.includes('onSwipeableOpen={onSwipe}') && !ns.includes('onSwipeableWillOpen') && !ns.includes('onSwipeableOpenStartDrag'));
  check('NotificationsScreen.tsx: перемикач лише в режимі attention', ns.includes("const attnMode = mode === 'attention';") && ns.includes('{attnMode ? (\n        <View accessibilityRole="tablist"'));
  check('NotificationsScreen.tsx: аркуш лише в режимі attention', ns.includes('{attnMode && sheet ? ('));
  check('NotificationsScreen.tsx: «Позначити все…» лише з непобаченим на «Актуальному»', ns.includes("const hasUnseen = attnMode && view === 'active'") && ns.includes('{hasUnseen ? ('));
  check('NotificationsScreen.tsx: довге натискання — аркуш', ns.includes("onLongPress={actions.length > 0 ? () => onSheet(row, 'menu') : undefined}"));
  check('NotificationsScreen.tsx: догрузка лише після прокрутки', ns.includes('if (pageScrolled.current) n.loadMorePage();'));
  check('AttentionActions.tsx: «Відкласти» неактивна без часу', aa.includes('disabled={until === null}'));
  check('AttentionActions.tsx / NotificationsScreen.tsx: без прямих викликів API', !/notifyApi|session\.authed/.test(ns + aa));
  for (const [f, t] of [['NotificationsScreen.tsx', ns], ['AttentionActions.tsx', aa]] as const) {
    check(`${f}: без 'white' / 'black' / rgb(`, !/'white'|'black'|rgb\(/.test(t));
    check(`${f}: minTouch`, t.includes('minTouch'));
  }
  // ⛔ morning-brief: форма в контракті не описана.
  const srcFiles = fs.readdirSync(new URL('../src/', import.meta.url), { recursive: true }).filter((f) => /\.(ts|tsx)$/.test(f));
  const mb = srcFiles.filter((f) => read('src/' + f.replace(/\\/g, '/')).includes('morning-brief'));
  check(`src: немає morning-brief (${mb.length})`, mb.length === 0);
}

// MM-8c (Л2, Л4, Л5, Л7, Л8): заміри, рядки без контексту, дотик під час прокрутки, вкладки стрічки.
{
  const ns = src['NotificationsScreen.tsx'] ?? '';
  const sh = src['SharedScreen.tsx'] ?? '';
  const np = read('src/notifications/NotificationsProvider.tsx');
  const core = read('src/notifications/notifyCore.ts');
  const api = read('src/notifications/notifyApi.ts');
  // Л5: натискання і скрол — gesture-handler.
  const rnImport = ns.match(/import \{([^}]*)\} from 'react-native';/);
  const ghImport = ns.match(/import \{([^}]*)\} from 'react-native-gesture-handler';/);
  const names = (m: RegExpMatchArray | null) => (m ? m[1].split(',').map((x) => x.trim()) : []);
  check('NotificationsScreen.tsx: Pressable з react-native-gesture-handler', names(ghImport).includes('Pressable'));
  check('NotificationsScreen.tsx: Pressable не з react-native', !names(rnImport).includes('Pressable'));
  for (const x of ['FlatList', 'RefreshControl', 'ScrollView']) {
    check(`NotificationsScreen.tsx: ${x} з gesture-handler, не з react-native`, names(ghImport).includes(x) && !names(rnImport).includes(x));
  }
  check('NotificationsScreen.tsx: SectionList — скрол gesture-handler', ns.includes('renderScrollComponent={renderScroll}')
    && ns.includes('const renderScroll = (p: ScrollViewProps) => <ScrollView {...p} />;'));
  check('NotificationsScreen.tsx: Pressable без пропсів зв\'язку', !/simultaneousWith|requireToFail|block=/.test(ns));
  // Л4: рядки — memo, без контексту; час — раз на хвилину.
  check('NotificationsScreen.tsx: useNotifications( — лише раз (екран)', ns.split('useNotifications(').length - 1 === 1
    && ns.indexOf('useNotifications(') < ns.indexOf('function openRow('));
  for (const r of ['AttnRowView', 'DoneRowView', 'ActivityRowView', 'FeedRowView']) {
    check(`NotificationsScreen.tsx: ${r} — memo`, ns.includes(`const ${r} = memo(function ${r}(`));
  }
  check('NotificationsScreen.tsx: «зараз» — стан і таймер раз на хвилину', !ns.includes('const now = new Date()') && ns.includes('const MINUTE_MS = 60000;')
    && ns.includes('setInterval(() => setNow(new Date()), MINUTE_MS)') && ns.includes('clearInterval(h);'));
  check('NotificationsScreen.tsx: сталі колбеки рядків', ns.includes('const onOpen = useCallback<OnRow>(') && ns.includes('const onAct = useCallback<OnAct>(')
    && ns.includes('const onRead = useCallback('));
  check('NotificationsScreen.tsx: роздільник — сталий', ns.split('ItemSeparatorComponent={Sep}').length - 1 === 2 && !ns.includes('ItemSeparatorComponent={() =>'));
  // Л7, Л8: вкладки й чипи — лише в режимі feed.
  for (const s of ["label: 'Важливі'", "label: 'Усе'", "label: 'Завдання'"]) check(`NotificationsScreen.tsx: текст ${s}`, ns.includes(s));
  const feedAt = ns.indexOf('{feedMode ? (');
  check('NotificationsScreen.tsx: сегменти й чипи — лише в режимі feed', ns.includes("const feedMode = mode === 'feed';") && feedAt > 0
    && ns.split('FEED_TABS.map(').length - 1 === 1 && ns.split('FEED_SOURCES.map(').length - 1 === 1
    && ns.indexOf('FEED_TABS.map(') > feedAt && ns.indexOf('FEED_SOURCES.map(') > feedAt && ns.indexOf('FEED_SOURCES.map(') < ns.indexOf('{attnMode && n.actionMsg ? ('));
  check('NotificationsScreen.tsx: крапка «Активності» — hasTier2', ns.includes("t.key === 'activity' && feedCounts.hasTier2"));
  check('NotificationsScreen.tsx: число «Завдань» — byTasks[вкладка] > 0', ns.includes('feedCounts.byTasks[feedTab]') && ns.includes("s.key === 'work_items' && tasksCount > 0"));
  check('NotificationsScreen.tsx: «Прочитати все» — непрочитане поточної вкладки', ns.includes('it.read_at === null && inTab(it, feedTab)'));
  check('notifyCore.ts: inTab — Tier 2 ⇔ «Активність»', core.includes("return tab === 'activity' ? item.tier === 2 : item.tier !== 2;"));
  check('NotificationsProvider.tsx: фокус — «Важливі» + «Усе»', np.includes("setFeedView('important', 'all');"));
  check('NotificationsProvider.tsx: «Прочитати все» — поточна вкладка, локально лише її рядки', np.includes("postReadAll(t, tab, src === 'work_items' ? 'work_items' : undefined)")
    && np.includes('f.filter((it) => inTab(it, tab))'));
  check('notifyApi.ts: read-all — тіло лише з заданих ключів', api.includes('if (tab) body.tab = tab;') && api.includes('if (source) body.source = source;'));
  check('notifyApi.ts: стрічка — tab і source', api.includes('q += `&tab=${opts.tab}`') && api.includes('q += `&source=${opts.source}`'));
  // Л2: кожен console.log — під __DEV__; у рядках [notify] / [shared] — без текстів, назв, імен і запитів.
  const logFiles: Record<string, string> = {
    'src/notifications/NotificationsProvider.tsx': np, 'src/notifications/notifyCore.ts': core, 'src/notifications/notifyApi.ts': api,
    'src/screens/NotificationsScreen.tsx': ns, 'src/screens/SharedScreen.tsx': sh,
  };
  for (const [f, t] of Object.entries(logFiles)) {
    const all = t.split('console.').length - 1;
    const guarded = t.split('if (__DEV__) console.log(`').length - 1;
    check(`${f}: кожен console.log — під __DEV__ (${guarded}/${all})`, all === guarded);
    const lines = t.split('\n').filter((l) => l.includes('console.log(`[notify]') || l.includes('console.log(`[shared]'));
    for (const l of lines) {
      const exprs = [...l.matchAll(/\$\{([^}]*)\}/g)].map((m) => m[1]);
      const bad = exprs.filter((e) => /\b(title|text|body|name|actor_name|q|qq|query)\b(?!\.length)/.test(e));
      check(`${f}: рядок заміру без даних людей (${bad.join(',') || 'ok'})`, bad.length === 0);
    }
  }
  check('NotificationsProvider.tsx: заміри [notify] є', np.includes('`[notify] лічильник ') && np.includes('`[notify] список active ')
    && np.includes('`[notify] список feed ') && np.includes('`[notify] сторінка done ') && np.includes('`[notify] побачено '));
  check('NotificationsScreen.tsx: замір відкриття', ns.includes('`[notify] відкриття → на екрані '));
  check('SharedScreen.tsx: заміри на екрані й розбір', sh.includes('на екрані ${Date.now() - s.t} мс') && sh.includes('`[shared] links розбір ${out.length} '));
  // Нових /attention* поза attn( немає: кожна функція notifyApi з /attention — у провайдері лише через attn((t) => …).
  const attnFns = [...api.matchAll(/export function (\w+)\([^)]*\)[^{]*\{([^]*?)\n\}/g)].filter((m) => m[2].includes('attention')).map((m) => m[1]);
  const body = np.slice(np.indexOf('export function NotificationsProvider'));
  // MM-9c: +1 — postDiscussionOpened (кличе TaskChatScreen лише співробітнику — частина Б MM-9c).
  check(`notifyApi.ts: функцій /attention — 12 (${attnFns.length})`, attnFns.length === 12);
  for (const fn of attnFns) {
    const calls = body.split(fn + '(').length - 1;
    const guarded = body.split('attn((t) => ' + fn + '(').length - 1;
    check(`NotificationsProvider.tsx: ${fn} — лише через attn (${guarded}/${calls})`, calls === guarded);
  }
  const srcAll = fs.readdirSync(new URL('../src/', import.meta.url), { recursive: true }).map((f) => f.replace(/\\/g, '/')).filter((f) => /\.(ts|tsx)$/.test(f));
  const attnUse = srcAll.filter((f) => f !== 'notifications/notifyApi.ts' && /['`]\/attention|\/api\/mediora\/attention/.test(read('src/' + f)));
  check(`src: шлях /attention — лише в notifyApi.ts (${attnUse.join(',')})`, attnUse.length === 0);
}

// MM-9a (Л5–Л10): «Мої завдання» — екран, аркуш, провайдер, маршрути.
{
  const ts = src['TasksScreen.tsx'] ?? '';
  const tf = src['TaskFilters.tsx'] ?? '';
  const tp = read('src/tasks/TasksProvider.tsx');
  const tc = read('src/tasks/tasksCore.ts');
  const ta = read('src/tasks/tasksApi.ts');
  check('TasksScreen.tsx і TaskFilters.tsx на місці', ts !== '' && tf !== '');
  // Л5: натискання і скрол — gesture-handler; SectionList — renderScrollComponent.
  const rnImport = ts.match(/import \{([^}]*)\} from 'react-native';/);
  const ghImport = ts.match(/import \{([^}]*)\} from 'react-native-gesture-handler';/);
  const names = (m: RegExpMatchArray | null) => (m ? m[1].split(',').map((x) => x.trim()) : []);
  for (const x of ['Pressable', 'FlatList', 'RefreshControl', 'ScrollView']) {
    check(`TasksScreen.tsx: ${x} з gesture-handler, не з react-native`, names(ghImport).includes(x) && !names(rnImport).includes(x));
  }
  check('TasksScreen.tsx: SectionList — скрол gesture-handler', ts.includes('renderScrollComponent={renderScroll}')
    && ts.includes('const renderScroll = (p: ScrollViewProps) => <ScrollView {...p} />;'));
  check('TasksScreen.tsx: useTasks( — лише раз, в екрані', ts.split('useTasks(').length - 1 === 1 && ts.indexOf('useTasks(') < ts.indexOf('const TaskRowView'));
  check('TasksScreen.tsx: рядок — memo', ts.includes('const TaskRowView = memo(function TaskRowView('));
  const rowBody = ts.slice(ts.indexOf('const TaskRowView'), ts.indexOf('function SwipeAction('));
  check('TasksScreen.tsx: рядок без useTasks( і без контексту', rowBody.length > 0 && !rowBody.includes('useTasks(') && !rowBody.includes('latest.current'));
  check('TasksScreen.tsx: «зараз» — раз на хвилину', ts.includes('const MINUTE_MS = 60000;') && ts.includes('setInterval(() => setNow(new Date()), MINUTE_MS)')
    && ts.includes('clearInterval(h);') && !ts.includes('const now = new Date()'));
  check('TasksScreen.tsx: свайп — ReanimatedSwipeable, лише доведений до кінця', ts.includes("from 'react-native-gesture-handler/ReanimatedSwipeable'")
    && ts.includes('onSwipeableOpen={onSwipe}') && !ts.includes('onSwipeableWillOpen'));
  // MM-9d (Л11): свайп вліво — renderRightActions лише під canDue (canSwipeDue); статус вправо — без змін.
  check('TasksScreen.tsx: свайп — лише canSwipe', ts.includes('swipe={canSwipe(item, view.scope, meId, external)}') && ts.includes('const action = swipe ? primaryAction(row.status) : null;')
    && ts.includes('enabled={action !== null || canDue}'));
  check('TasksScreen.tsx: дія для читача екрана', ts.includes("...(action ? [{ name: 'status', label: ACTION_LABELS[action] }] : [])")
    && ts.includes('accessibilityActions={a11y.length > 0 ? a11y : undefined}'));
  // MM-9b (Л9): тап по рядку — картка; Pressable gesture-handler усередині ReanimatedSwipeable (прокрутка не відкриває).
  const swAt = rowBody.indexOf('<ReanimatedSwipeable');
  const prAt = rowBody.indexOf('<Pressable');
  check('TasksScreen.tsx: рядок — Pressable усередині ReanimatedSwipeable', swAt > 0 && prAt > swAt && rowBody.includes('</Pressable>\n    </ReanimatedSwipeable>'));
  check('TasksScreen.tsx: тап по рядку — onOpen(row.id), router.push(/task/…)', rowBody.includes('onPress={() => onOpen(row.id)}')
    && ts.includes("const onOpen = useCallback<OnOpen>((id) => router.push(`/task/${id}`), []);"));
  check('TasksScreen.tsx: рядок — accessibilityRole="button", без onLongPress', rowBody.includes('accessibilityRole="button"') && !rowBody.includes('onLongPress'));
  check('TasksScreen.tsx: без прямих викликів API', !/tasksApi|session\.authed|work-items/.test(ts + tf));
  check('TasksScreen.tsx: фокус — провайдеру', ts.includes('useFocusEffect(') && ts.includes('setFocused(true);') && ts.includes('setFocused(false);'));
  check('TasksScreen.tsx: пошук — clampQ за 400 мс', ts.includes('const SEARCH_PAUSE = 400;') && ts.includes('setQuery(clampQ(text))'));
  check('TasksScreen.tsx: групи — groupsOn', ts.includes('const grouped = groupsOn(view.status, view.sort, view.groups);'));
  check('TasksScreen.tsx: смужка повідомлення — polite', ts.includes('{t.actionMsg ? (') && ts.includes('accessibilityLiveRegion="polite"'));
  check('TasksScreen.tsx: значок на чипі — badge / onBadge, на обраному інверсно', ts.includes("backgroundColor: on ? c.onBadge : c.badge") && ts.includes("color={on ? 'badge' : 'onBadge'}"));
  for (const s of ['"Пошук у завданнях"', '"Очистити пошук"', '"Вигляд і фільтри"', '` · фільтри: ${filtersOn}`', 'Не вдалося завантажити завдання.',
    'label="Спробувати ще"', 'title="Мої завдання"', 'statusIcon(row.status)',
    '"flame"', '"chatbubble-outline"', '"git-branch-outline"', '"checkbox-outline"', 'minTouch']) {
    check(`TasksScreen.tsx: містить ${s}`, ts.includes(s));
  }
  // Л6: аркуш; зовнішньому — без «Тег», «Виконавець», «Лише з сигналом» (усі входження — під !external).
  for (const s of ['>Вигляд і фільтри<', '>Скинути<', 'text="Статус"', 'text="Порядок"', 'text="Групи"', "label: 'Без груп'", 'text="Фільтри"',
    'label="Клієнт"', "'будь-який'", "'будь-хто'", 'label="Будь-який"', 'label="Показати"', '<Modal', 'c.scrim', '<Switch', '<PeoplePicker', 'title="Виконавець"']) {
    check(`TaskFilters.tsx: містить ${s}`, tf.includes(s));
  }
  const guardAt = tf.indexOf('{!external ? (');
  const guardEnd = guardAt >= 0 ? tf.indexOf('\n            ) : null}', guardAt) : -1;
  const pickAt = tf.indexOf('if (picker && !external) {');
  const pickEnd = pickAt >= 0 ? tf.indexOf('\n  }\n', pickAt) : -1;
  let open = tf;
  if (guardAt >= 0 && guardEnd > guardAt) open = open.slice(0, guardAt) + open.slice(guardEnd);
  const pickBlock = pickAt >= 0 && pickEnd > pickAt ? tf.slice(pickAt, pickEnd) : '';
  open = open.replace(pickBlock, '');
  for (const s of ['Тег', 'Виконавець', 'Лише з сигналом', 'PeoplePicker']) {
    const rest = open.replace(/^\/\/.*$/gm, '').replace("import { PeoplePicker } from './PeoplePicker';", '');
    check(`TaskFilters.tsx: «${s}» — лише під !external`, guardAt > 0 && !rest.includes(s));
  }
  check('TaskFilters.tsx: «Групи» неактивні поза порядком за терміном', tf.includes("const groupsAllowed = v.sort === 'due' || v.sort === 'due_desc';") && tf.includes('disabled={!groupsAllowed}'));
  // Л2, Л8: /work-items — лише в tasksApi.ts; лише три маршрути.
  const srcAll = fs.readdirSync(new URL('../src/', import.meta.url), { recursive: true }).map((f) => f.replace(/\\/g, '/')).filter((f) => /\.(ts|tsx)$/.test(f));
  const wi = srcAll.filter((f) => f !== 'tasks/tasksApi.ts' && read('src/' + f).includes('/work-items'));
  check(`src: /work-items — лише в tasks/tasksApi.ts (${wi.join(',')})`, wi.length === 0);
  const routes = [...ta.matchAll(/\/work-items[^'`?]*/g)].map((m) => m[0].replace(/\$\{inline $/, ''));
  // MM-9b (Л2): + картка й файли завдання; ⛔ PATCH, ролі, чек-листи, завантаження, історія, TimeWork, обговорення.
  // MM-9c (Л7): + обговорення — discussion, messages, watch, mention-candidates, файли повідомлень.
  // MM-9d (Л3): + PATCH картки (той самий шлях), теги (підказки, додати, прибрати), ролі (assignee, acceptor, roles ×2, author,
  // leave-collaborator), DELETE картки (той самий шлях) — 21 входження.
  // MM-9e (Л6, коміт А): + чек-листи — POST / PATCH / DELETE списку (3), POST пункту, PATCH і DELETE пункту (2) — 27.
  // MM-9e (Л6, коміт Б): + файли завдання — POST, PATCH і DELETE (3), історія — 31.
  // MM-9f (Л5): + створення — POST /work-items (той самий шлях, що список) — 32. Передзаповнення — /work-item-subjects (не /work-items).
  // MM-9g (Л8): + картинка опису — POST …/attachments?inline=1 (uploadInlineImage) — 33.
  check(`tasksApi.ts: лише відомі маршрути (${routes.length}: ${routes.join(' ')})`, routes.length === 33 &&routes.includes('/work-items') && routes.includes('/work-items/unread-count')
    && routes.includes('/work-items/${encodeURIComponent(id)}/status') && routes.includes('/work-items/${encodeURIComponent(id)}')
    && routes.includes('/work-items/${encodeURIComponent(taskId)}/attachments/${encodeURIComponent(attId)}'));
  check('tasksApi.ts: тіло статусу — { action } і comment лише коли задано', ta.includes('const body: { action: CardAction; comment?: string } = { action };')
    && ta.includes('if (comment !== undefined) body.comment = comment;'));
  // MM-9c: обговорення відкрито (Л7); MM-9d: PATCH і DELETE відкрито (Л3); ⛔ і далі — історія, TimeWork, чек-листи, «Медіа · Файли · Посилання».
  // MM-9e: чек-листи (коміт А) і історія (коміт Б) відкрито (Л6).
  // MM-9f (Л5): передзаповнення відкрито (коміт Б) — його перевіряє блок 9f.
  check('tasksApi.ts: без timework / agreed-hours / messages/shared',
    !/timework|agreed-hours|messages\/shared/.test(ta.replace(/^\/\/.*$/gm, '')));
  check('tasksCore.ts: значки статусу — пʼять', ["'ellipse-outline'", "'contrast'", "'radio-button-on'", "'checkmark-circle'", "'pause-circle-outline'"].every((x) => tc.includes(x)));
  check('tasksCore.ts: без RN і expo', !/from 'react|from 'expo|from '@/.test(tc));
  check('tasksCore.ts: зовнішньому — без tag / assignee_id / signal', tc.includes('tag: external ? null : filters.tag,') && tc.includes('signal: external ? false : filters.signal,'));
  check('TasksProvider.tsx: запит — лише через queryFor', tp.split('getWorkItems(t, q)').length - 1 === 2 && tp.split('queryFor(').length - 1 === 2);
  check('TasksProvider.tsx: ключ mediora.tasksView', tp.includes("export const VIEW_KEY = 'mediora.tasksView';"));
  check('TasksProvider.tsx: межі 30 с / 500 мс / 2 с', tp.includes('const COUNTS_MS = 30000;') && tp.includes('const LIVE_COUNTS_MS = 500;') && tp.includes('const LIVE_LIST_MS = 2000;'));
  // MM-9c (Л4): набір перенесено в tasksCore.ts (TASKS_LIVE_TYPES) і доповнено work_item_message.
  check('TasksProvider.tsx: події потоку', read('src/tasks/tasksCore.ts').includes("new Set(['notification', 'attention_changed', 'work_item_read', 'resync', 'work_item_message'])"));
  check('TasksProvider.tsx: свайп — canSwipe і без повтору', tp.includes('!canSwipe(row, viewRef.current.scope, meRef.current, externalRef.current)')
    && tp.includes('if (busy.current.has(row.id)) return;'));
  check('TasksProvider.tsx: пошук і фільтри не зберігаються', tp.split('AsyncStorage.setItem(').length - 1 === 1 && tp.includes('AsyncStorage.setItem(VIEW_KEY, JSON.stringify(v))'));
  // Л4: кожен console.log — під __DEV__, у рядках [tasks] — без назв, імен і тексту пошуку.
  for (const [f, t] of Object.entries({ 'src/tasks/TasksProvider.tsx': tp, 'src/tasks/tasksCore.ts': tc, 'src/tasks/tasksApi.ts': ta,
    'src/screens/TasksScreen.tsx': ts, 'src/screens/TaskFilters.tsx': tf })) {
    const all = t.split('console.').length - 1;
    const guarded = t.split('if (__DEV__) console.log(`[tasks] ').length - 1;
    check(`${f}: кожен console.log — під __DEV__ (${guarded}/${all})`, all === guarded);
    for (const l of t.split('\n').filter((x) => x.includes('console.log('))) {
      const exprs = [...l.matchAll(/\$\{([^}]*)\}/g)].map((m) => m[1]);
      const bad = exprs.filter((e) => /\b(title|text|name|q|query|qq)\b(?!\.length)/.test(e));
      check(`${f}: рядок заміру без даних людей (${bad.join(',') || 'ok'})`, bad.length === 0);
    }
  }
  check('TasksProvider.tsx: заміри [tasks] є', tp.includes('`[tasks] список ${v.scope} ${p.items.length} ${Date.now() - t0} мс`') && tp.includes('`[tasks] лічильник ${Date.now() - t0} мс`'));
  // Л7: провайдер і значок.
  hasRoute('_layout.tsx', ['<TasksProvider>', "from '../src/tasks/TasksProvider'"]);
  const lay = route['_layout.tsx'];
  check('app/_layout.tsx: TasksProvider усередині NotificationsProvider', lay.indexOf('<NotificationsProvider>') < lay.indexOf('<TasksProvider>')
    && lay.indexOf('</TasksProvider>') < lay.indexOf('</NotificationsProvider>'));
  hasRoute('(tabs)/_layout.tsx', ['useTasks()', '`Мої завдання, з сигналом: ${signals}`', "'Мої завдання'", 'tabBarBadge: badgeText(signals)', "t.name === 'tasks' ? tasks"]);
}

// MM-9b (Л5, Л7, Л8, Л11, Л14): картка завдання — маршрут, екран, показ опису, аркуш «Повернути в роботу».
{
  const noComments = (x: string) => x.replace(/^\s*\/\/.*$/gm, '');
  const tk = src['TaskScreen.tsx'] ?? '';
  const rd = src['RichDocView.tsx'] ?? '';
  const rs = src['TaskReturnSheet.tsx'] ?? '';
  const card = read('src/tasks/taskCard.ts');
  const doc = read('src/tasks/richDoc.ts');
  const hook = read('src/tasks/useTaskCard.ts');
  check('TaskScreen.tsx, RichDocView.tsx, TaskReturnSheet.tsx на місці', tk !== '' && rd !== '' && rs !== '');
  check('маршрут task/[id] є', ROUTES.includes('task/[id].tsx'));
  hasRoute('task/[id].tsx', ['<TaskScreen id={', '/^[1-9][0-9]{0,15}$/.test(raw)']);
  hasRoute('_layout.tsx', ['name="task/[id]"', "title: 'Завдання'"]);
  const lay = route['_layout.tsx'] ?? '';
  const at = lay.indexOf('name="task/[id]"');
  check('_layout.tsx: task/[id] — опції як у chat/[id]', at > 0 && lay.slice(at, lay.indexOf('/>', at)).includes('headerShown: true')
    && lay.slice(at, lay.indexOf('/>', at)).includes("headerBackButtonDisplayMode: 'minimal'"));
  // Опис — без WebView і HTML; посилання — лише href спану.
  const rdCode = noComments(rd);
  check('RichDocView.tsx: без WebView', !/WebView/.test(rdCode));
  check('RichDocView.tsx: без dangerouslySetInnerHTML', !/dangerouslySetInnerHTML/.test(rdCode));
  check('RichDocView.tsx: без html', !/html/i.test(rdCode));
  check('RichDocView.tsx: Linking.openURL — раз, у openLink(href)', rdCode.split('Linking.openURL(').length - 1 === 1 && rdCode.includes('Linking.openURL(href)')
    && rdCode.includes('function openLink(href: string)'));
  const calls = [...rdCode.matchAll(/openLink\(([^)]*)\)/g)].map((m) => m[1]).filter((a) => a !== 'href: string');
  check(`RichDocView.tsx: openLink — лише з href спану чи splitLinks (${calls.join(',')})`, calls.length === 2 && calls.every((a) => a === 'href' || a === 'p.href'));
  check('RichDocView.tsx: href — з richDoc (const href = s.href)', rdCode.includes('const href = s.href;'));
  check('RichDocView.tsx: картинка — useMedioraImage(workItemFileUrl(', rdCode.includes('useMedioraImage(workItemFileUrl(taskId, id, true))'));
  check('RichDocView.tsx: згорнуто — 8 блоків', rdCode.includes('const COLLAPSED = 8;') && rdCode.includes('docSize(blocks) > COLLAPSED'));
  check('RichDocView.tsx: код — codeFont', rdCode.includes('codeFont(Platform.OS)'));
  check('RichDocView.tsx: таблиця — мін. ширина клітинки 96', rdCode.includes('const CELL_MIN = 96;'));
  // Картка: без історії, TimeWork, згадок; правки немає. MM-9c: обговорення — лише кнопкою (discussionRoute), без маршрутів API.
  const tkCode = noComments(tk);
  // MM-9e: «Історія» — окремий екран (router.push(`/task-history/…`)); маршрутів історії API в картці немає.
  for (const x of ['getTaskHistory', '/history', 'timework', 'mention-candidates', '/discussion`', 'openDiscussion']) {
    check(`TaskScreen.tsx: без ${x}`, !tkCode.includes(x));
  }
  check('TaskScreen.tsx: без прямих викликів API', !/session\.authed|request\(/.test(tkCode + noComments(rd) + noComments(rs)));
  check('TaskScreen.tsx: дії — рівно card.actions', tkCode.includes('card.actions.map((a) =>') && tkCode.includes('CARD_ACTION_LABELS[action]'));
  check('TaskScreen.tsx: «Повернути в роботу» — аркуш', tkCode.includes("if (a === 'return') setSheet(true);") && tkCode.includes('<TaskReturnSheet'));
  check('TaskScreen.tsx: смужка — polite', tkCode.includes('accessibilityLiveRegion="polite"'));
  check('TaskScreen.tsx: значок статусу — спільний statusIcon', tkCode.includes('statusIcon(card.status)') && tkCode.includes('statusIcon(x.status)'));
  // MM-9e: рядок файлу перенесено в TaskFilesBlock.tsx.
  const fbCode = noComments(src['TaskFilesBlock.tsx'] ?? '');
  check('TaskFilesBlock.tsx: файли — useMedioraImage(workItemFileUrl(…, false)), open / share', fbCode.includes('useMedioraImage(workItemFileUrl(taskId, f.id, false))')
    && fbCode.includes('run(openAttachment)') && fbCode.includes('run(shareAttachment)') && tkCode.includes('<TaskFilesBlock card={card} parts={parts} onFail={showNote} />'));
  check('TaskScreen.tsx: підзавдання й батьківське — router.push(/task/…)', tkCode.includes('router.push(`/task/${x.id}`)')
    && tkCode.includes("router.push(`/task/${card.parent?.id ?? ''}`)"));
  check('TaskReturnSheet.tsx: «Повернути» неактивна з порожнім коментарем', rs.includes('const comment = text.trim();')
    && rs.includes("disabled={comment === ''}") && rs.includes("if (comment === '' || busy) return;"));
  check('TaskReturnSheet.tsx: аркуш — Modal + scrim, useKeyboardInset', rs.includes('<Modal') && rs.includes('c.scrim') && rs.includes('useKeyboardInset()'));
  // Л11: тексти дослівно.
  // MM-9e: чек-листи — ChecklistBlock.tsx, файли — TaskFilesBlock.tsx.
  const ui = tk + rd + rs + card + (src['ChecklistBlock.tsx'] ?? '') + (src['TaskFilesBlock.tsx'] ?? '');
  for (const x of ['Завдання недоступне.', 'Завдання не знайдено або тобі його не видно.', 'label="Назад"', '"Відповідальний"', '"Поставив"', '"Приймає"',
    '"Термін"', '"Клієнт"', '"Простір"', '"Теги"', '"План"', 'GROUP_TITLES.none', '>—<', '} год ${m} хв', '} год`', '} хв`', '>Важливе<', '"Опис"',
    "'Чек-лист'", '"Підзавдання"', '>Файли<', '"Співвиконавці"', '"Спостерігачі"', "'Показати повністю'", "'Згорнути'", "'Зображення'",
    'accessibilityLabel="Поділитись"', "'Відкласти'", "'Повернути в роботу'", 'label="Повернути"', 'label="Скасувати"', '"Що треба доробити?"',
    "'Напиши, що треба доробити.'", 'Не вдалося завантажити завдання.', 'label="Спробувати ще"', "'Не вдалося відкрити файл.'"]) {
    check(`картка: текст ${x}`, ui.includes(x));
  }
  check('taskCard.ts і richDoc.ts: без RN і expo', !/from 'react|from 'expo|from '@/.test(card + doc));
  for (const [f, x] of Object.entries({ 'src/screens/TaskScreen.tsx': tk, 'src/screens/RichDocView.tsx': rd, 'src/screens/TaskReturnSheet.tsx': rs,
    'src/tasks/taskCard.ts': card, 'src/tasks/richDoc.ts': doc, 'src/tasks/useTaskCard.ts': hook })) {
    const all = x.split('console.').length - 1;
    const guarded = x.split('if (__DEV__) console.log(`[tasks] ').length - 1;
    check(`${f}: кожен console.log — під __DEV__ (${guarded}/${all})`, all === guarded);
    check(`${f}: без Bearer / Authorization`, !/Bearer|Authorization/.test(x));
  }
}

// MM-9b (Л6, Л9, Л10): шляхи в картку, «прочитано» предмета, кімната наживо.
{
  const srcAll = fs.readdirSync(new URL('../src/', import.meta.url), { recursive: true }).map((f) => f.replace(/\\/g, '/')).filter((f) => /\.(ts|tsx)$/.test(f));
  const rsUse = srcAll.filter((f) => f !== 'notifications/notifyApi.ts' && read('src/' + f).includes('read-subject'));
  check(`src: read-subject — лише в notifyApi.ts (${rsUse.join(',')})`, rsUse.length === 0);
  const srUse = srcAll.filter((f) => read('src/' + f).includes('subscribeRooms')).sort();
  check(`src: subscribeRooms — лише в messengerApi.ts і useLiveStream.ts (${srUse.join(',')})`,
    srUse.length === 2 && srUse[0] === 'messenger/messengerApi.ts' && srUse[1] === 'messenger/useLiveStream.ts');
  const api = read('src/messenger/messengerApi.ts');
  check('messengerApi.ts: subscribeBatch — сигнатура без змін', api.includes('export function subscribeBatch(token: string, connId: string, ids: readonly number[]): Promise<unknown> {')
    && api.includes("add: ids.map((id) => ({ subject_type: 'conversation', subject_id: id })), remove: []"));
  const ls = read('src/messenger/useLiveStream.ts');
  check('useLiveStream.ts: кімнати на кожному conn і при зміні реєстру', ls.includes('syncRooms(conn);') && ls.includes('onRoomsChange(() => {')
    && ls.includes('roomsDiff(roomsSnapshot(), conn.rooms, conn.blocked)'));
  check('useLiveStream.ts: відмова кімнаті — не повторювати до наступного conn', ls.includes('conn.blocked.add(k)') && ls.includes('blocked: new Set()'));
  check('useLiveStream.ts: conn_gone кімнат — закрити потік', ls.includes('if (sk.connGone) { conn.ctrl.abort(); return; }'));
  const lr = read('src/messenger/liveRooms.ts');
  check('liveRooms.ts: без RN і expo', !/from 'react|from 'expo|from '@/.test(lr));
  const hook = read('src/tasks/useTaskCard.ts');
  check('useTaskCard.ts: показ — useFocusEffect, read-subject, лічильники', hook.includes('useFocusEffect(useCallback(() => {')
    && hook.includes("postReadSubject(t, 'work_item', forId)") && hook.includes("emitLive({ type: 'notification_read_local', data: {} })")
    && hook.includes('tasksRef.current.refreshCounts()'));
  check('useTaskCard.ts: кімната — лише поки у фокусі', hook.includes("const unwatch = watchRoom('work_item', id);") && hook.includes('unwatch();'));
  check('useTaskCard.ts: subject_activity цього завдання — рядком; ≤ 1 с', hook.includes("d.subject_type === 'work_item' && String(d.subject_id) === idRef.current")
    && hook.includes('const LIVE_MS = 1000;'));
  check('useTaskCard.ts: resync і фон — перечитати', hook.includes("if (ev.type === 'resync') { liveReload(); return; }") && hook.includes("if (st === 'active') liveReload();"));
  for (const [f, x] of Object.entries({ 'src/messenger/liveRooms.ts': lr })) {
    check(`${f}: без console.log`, !x.includes('console.'));
  }
}

// MM-9c, частина А (Л2, Л3): клавіатура на Android з нижньою смугою; чипи вкладок — з проміжком під пошуком.
{
  const ts = read('src/screens/TasksScreen.tsx');
  check('TasksScreen.tsx: ряд чипів — marginTop під пошуком', ts.includes('style={[styles.grow0, { marginTop: theme.space.sm }]}'));
  const kb = read('src/ui/useKeyboardInset.ts');
  check('useKeyboardInset.ts: keyboardPad і useSafeAreaInsets', kb.includes('keyboardPad(Platform.OS, height, bottom)') && kb.includes('useSafeAreaInsets().bottom'));
  check('useKeyboardInset.ts: console.log лише під __DEV__', kb.split('console.log').length === 2 && kb.includes("if (__DEV__ && enabled && height > 0) console.log('[kb]'"));
  check('useKeyboardInset.ts: без KeyboardAvoidingView', !kb.includes('KeyboardAvoidingView'));
  const tp = read('src/tasks/TasksProvider.tsx');
  check('TasksProvider.tsx: набір подій — TASKS_LIVE_TYPES з ядра', tp.includes('TASKS_LIVE_TYPES.has(ev.type)') && !tp.includes('const LIVE_TYPES'));
}

// MM-9c, частина Б (Л7–Л17): обговорення завдання — маршрут, межі API, зовнішній, адреса файлів, тексти.
{
  const srcAll = fs.readdirSync(new URL('../src/', import.meta.url), { recursive: true }).map((f) => f.replace(/\\/g, '/')).filter((f) => /\.(ts|tsx)$/.test(f));
  check('app/task-chat/[id].tsx на місці', ROUTES.includes('task-chat/[id].tsx'));
  const tcr = route['task-chat/[id].tsx'] ?? '';
  check('task-chat/[id].tsx: id — рядок цифр, ?m= → focusId', tcr.includes('/^[1-9][0-9]{0,15}$/.test(raw) ? raw : null') && tcr.includes('focusId={posInt(m)}'));
  const lay = route['_layout.tsx'];
  check('_layout.tsx: Stack.Screen task-chat/[id] — «Обговорення»', /name="task-chat\/\[id\]"\s*options=\{\{\s*title: 'Обговорення'/.test(lay));
  // Маршрути обговорення — лише в tasksApi.ts; discussion-opened — лише в notifyApi.ts.
  const only = (needle: string, home: string) => srcAll.filter((f) => f !== home && read('src/' + f).includes(needle));
  for (const n of ['mention-candidates', '/discussion`', '/watch`', '/messages/attachments']) {
    const out = only(n, 'tasks/tasksApi.ts');
    check(`src: ${n} — лише в tasksApi.ts (${out.join(',')})`, out.length === 0 && read('src/tasks/tasksApi.ts').includes(n));
  }
  const dop = only('discussion-opened', 'notifications/notifyApi.ts');
  check(`src: discussion-opened — лише в notifyApi.ts (${dop.join(',')})`, dop.length === 0);
  // Зовнішній: кімната розмови й «Для мене» — лише під «не зовнішній» (гард рядком).
  const tcs = read('src/screens/TaskChatScreen.tsx');
  const convRoom = tcs.split("watchRoom('conversation'").length - 1;
  check('TaskChatScreen.tsx: кімната conversation — рівно одна і під !external',
    convRoom === 1 && tcs.includes("if (!external && mode === 'chat' && cid !== null) unwatchConv = watchRoom('conversation', String(cid));"));
  check('TaskChatScreen.tsx: кімната work_item — усім', tcs.includes("watchRoom('work_item', id)"));
  check('TaskChatScreen.tsx: postDiscussionOpened — рівно один і під !external',
    tcs.split('postDiscussionOpened(').length - 1 === 1 && tcs.includes('if (!ready || external) return undefined;\n    void session.authed((t) => postDiscussionOpened('));
  check('TaskChatScreen.tsx: файли не учасника — маршрут завдання', tcs.includes('taskMessageFilePath(id, attId, inline)') && tcs.includes("state.mode === 'read' ? <AttachmentPathProvider path={path}>"));
  check('TaskChatScreen.tsx: «Приєднатися» = watchTask + openDiscussion', /watchTask\(t, id\)[\s\S]*?openDiscussion\(t, id\)/.test(tcs));
  check('TaskChatScreen.tsx: без read-subject і postReadSubject', !tcs.includes('read-subject') && !tcs.includes('postReadSubject'));
  // Згадки: серверні — лише співробітнику; Софі в обговоренні немає.
  const cs = read('src/screens/ChatScreen.tsx');
  check('ChatScreen.tsx: getMentionCandidates — лише співробітнику, q ≥ 2', cs.includes('if (taskId === null || external || mqText === null || mqText.length < 2) return undefined;')
    && cs.split('getMentionCandidates(').length - 1 === 1);
  check('ChatScreen.tsx: відповідь для старого q — геть', cs.includes('if (mqNow.current === q) setServer({ q, data });') && cs.includes('server.q === mq.q'));
  check('ChatScreen.tsx: Софі — не в обговоренні', cs.includes('if (!isGroup || external || task || sofiAsked.current) return undefined;'));
  check('ChatScreen.tsx: без task — /chat-info/ є', cs.includes("router.push('/chat-info/' + id)"));
  check('ChatScreen.tsx: читання — без поля вводу (поле лише в !readOnly)', cs.includes("{!readOnly && t.status === 'ready' ? (") && cs.split('<TextInput').length - 1 === 1);
  check('ChatScreen.tsx: читання — тап по реакції нічого, довгий тап — копіювання', cs.includes('onReact={readOnly ? noReact : onReact}') && cs.includes('readOnly ? copyOnly(m) : setActionsFor(m)'));
  check('ChatScreen.tsx: заголовок обговорення — до картки, без /chat-info', cs.includes('<DiscussionTitle title={title} subtitle={task.title} onPress={toCard} />'));
  // useThread: не учасник — без розмовних маршрутів.
  const ut = read('src/messenger/useThread.ts');
  check('useThread.ts: читання — getTaskMessages, реакції заборонені', ut.split('getTaskMessages(t, taskId').length - 1 === 3 && ut.includes('if (readMode || !m || reacting.current.has(k)) return null;'));
  check('useThread.ts: події завдання — рядками', ut.includes("String(d.subject_id) === taskId && d.activity === 'message'") && ut.includes('String(d.conversation_id) === String(id)'));
  check('useThread.ts: список чатів обговорення не чіпає', ut.split('if (taskId === null) void reloadQuiet();').length - 1 === 2);
  // Адреса файлів повідомлень — через контекст.
  for (const f of ['MessageBubble.tsx', 'PhotoViewer.tsx', 'ZoomableImage.tsx', 'VideoPage.tsx']) {
    check(`${f}: без attachmentPath( — лише useAttachmentPath`, !src[f].includes('attachmentPath(') && src[f].includes('useAttachmentPath'));
  }
  check('SharedScreen.tsx: як був (attachmentPath)', src['SharedScreen.tsx'].split('attachmentPath(').length - 1 === 3);
  // Картка: кнопка «Обговорення».
  const tk = read('src/screens/TaskScreen.tsx');
  check('TaskScreen.tsx: discussionRoute( і кнопка', tk.includes('router.push(discussionRoute(card.id))') && tk.includes('name="chatbubbles-outline"'));
  check('TaskScreen.tsx: доступність «Обговорення, N нових»', tk.includes('`Обговорення, ${unread} нових`'));
  // Пуші: рівно один рядок умови.
  const pp = read('src/push/PushProvider.tsx');
  check('PushProvider.tsx: hideForOpenTask в умові показу', pp.includes('const show = !isSilentPush(data) && !hideForOpenChat(data, getOpenChat()) && !hideForOpenTask(data, getOpenTask());'));
  // console.log у нових файлах — під __DEV__.
  for (const f of ['src/ui/keyboardCore.ts', 'src/tasks/discussion.ts', 'src/media/attachmentPathContext.tsx', 'src/screens/TaskChatScreen.tsx', 'app/task-chat/[id].tsx']) {
    const x = read(f);
    const logs = x.split('console.log').length - 1;
    const dev = x.split('if (__DEV__').length - 1;
    check(`${f}: console.log лише під __DEV__ (${logs})`, logs <= dev);
  }
  // Ядра без RN.
  for (const f of ['src/tasks/discussion.ts', 'src/ui/keyboardCore.ts']) check(`${f}: без RN і expo`, !/from 'react|from 'expo|from '@/.test(read(f)));
  // Тексти Л15.
  const texts = [
    ['src/screens/TaskChatScreen.tsx', 'Картка'], ['src/screens/TaskChatScreen.tsx', 'Не вдалося приєднатися. Спробуй ще раз.'],
    ['src/screens/TaskChatScreen.tsx', 'Не вдалося відкрити обговорення.'], ['src/screens/TaskChatScreen.tsx', 'Завдання не знайдено або тобі його не видно.'],
    ['src/screens/TaskChatScreen.tsx', 'Завдання недоступне.'], ['src/screens/ChatScreen.tsx', 'Ти не учасник обговорення — можна лише читати.'],
    ['src/screens/ChatScreen.tsx', 'label="Приєднатися"'], ['src/screens/ChatScreen.tsx', "'Обговорення'"], ['src/screens/TaskScreen.tsx', '>Обговорення<'],
    ['src/tasks/discussion.ts', "'Зміна в завданні'"],
  ];
  for (const [f, t] of texts) check(`${f}: текст ${t}`, read(f).includes(t));
}

// MM-9d, частина А (Л2–Л7, Л12, Л13, Л16): правка полів картки на місці.
{
  const noComments = (x: string) => x.replace(/^\s*\/\/.*$/gm, '');
  const tk = noComments(read('src/screens/TaskScreen.tsx'));
  const ta = read('src/tasks/tasksApi.ts');
  const hook = read('src/tasks/useTaskCard.ts');
  const ed = read('src/tasks/taskEdit.ts');
  const files = ['DueSheet.tsx', 'PlanSheet.tsx', 'ClientSheet.tsx', 'SpaceSheet.tsx', 'TagsField.tsx'];
  check('аркуші 9d на місці', files.every((f) => SCREENS.includes(f)));
  const sh: Record<string, string> = {};
  for (const f of files) sh[f] = src[f] ?? '';
  // Л6, Л12: правка поля — лише під perms.* (гард рядком).
  for (const g of ["onPress={perms.due ? () => open('due') : undefined}", "onPress={perms.client ? () => open('client') : undefined}",
    "onPress={perms.space ? () => open('space') : undefined}", '{perms.plan ? (', '{perms.tags ? (', '{perms.important ? (', '{perms.acceptance ? (',
    ') : card.perms.title ? (']) {
    check(`TaskScreen.tsx: правка під ${g}`, tk.includes(g));
  }
  check('TaskScreen.tsx: «Клієнт» — рядок-кнопка лише з perms.client', tk.split('<Field label="Клієнт"').length - 1 === 1
    && tk.includes('<Field label="Клієнт" onPress={perms.client ? '));
  check('TaskScreen.tsx: перемикачі — Switch, простір always — неактивне', tk.includes('<Switch') && tk.includes("card.spaceAcceptanceMode === 'always'")
    && tk.includes('disabled={always || t.editing}'));
  check('TaskScreen.tsx: «Змінити» — підказка рядка-кнопки', tk.split('accessibilityHint="Змінити"').length - 1 >= 2);
  check('TaskScreen.tsx: назва — порожня після trim — «Зберегти» неактивна', tk.includes("const clean = draft?.trim() ?? '';") && tk.includes("disabled={clean === ''}"));
  check('TaskScreen.tsx: PATCH — лише через t.edit', tk.includes('t.edit((tk) => patchWorkItem(tk, card.id, body))') && !/session\.authed|request\(/.test(tk));
  // Л3, Л10: маршрути правки — лише в tasksApi.ts.
  const srcAll = fs.readdirSync(new URL('../src/', import.meta.url), { recursive: true }).map((f) => f.replace(/\\/g, '/')).filter((f) => /\.(ts|tsx)$/.test(f));
  // PATCH месенджера (правка повідомлення, MM-7) — свій маршрут; тут — лише PATCH завдань.
  // MM-9e: + назва списку й пункт чек-листа (§5.13.12), назва файлу (§5.13.14).
  check('tasksApi.ts: PATCH завдання — картка, список, пункт, файл (4)', ta.split("method: 'PATCH'").length - 1 === 4);
  for (const x of ['clients/search', '/tags', '/spaces']) {
    const where = srcAll.filter((f) => f !== 'tasks/tasksApi.ts' && noComments(read('src/' + f)).includes(x));
    check(`src: ${x} — лише в tasks/tasksApi.ts (${where.join(',')})`, where.length === 0 && ta.includes(x));
  }
  // discussion.ts (MM-9c) лише підписує системний рядок «Додано задачу TimeWork» обговорення — маршрутом не є.
  // MM-9e: /history — історія завдання (§5.13.17) лише в tasksApi.ts.
  for (const x of ['timework', 'agreed-hours', '/history', '`${BASE}/users`', "'/api/mediora/users'"]) {
    const where = srcAll.filter((f) => !(x === 'timework' && f === 'tasks/discussion.ts') && !(x === '/history' && f === 'tasks/tasksApi.ts')
      && noComments(read('src/' + f)).includes(x));
    check(`src: без ${x} (${where.join(',')})`, where.length === 0);
  }
  check('tasksApi.ts: клієнти — excludeArchived=1', ta.includes('/clients/search?q=${encodeURIComponent(q)}&excludeArchived=1'));
  check('tasksApi.ts: тег у шляху — encodeURIComponent', ta.includes('/tags/${encodeURIComponent(tag)}'));
  check('tasksApi.ts: підказки тегів — limit=20', ta.includes('/work-items/tags?q=${encodeURIComponent(q)}&limit=20'));
  // Л5: без автоповтору; повтор, поки йде, — ігнорується; успіх — load.
  check('useTaskCard.ts: edit — повтор ігнорується', hook.includes("if (editingRef.current || !signedInRef.current) return '';"));
  check('useTaskCard.ts: edit — успіх → перечитати', hook.includes('await session.authed(fn);') && hook.includes("      await load('quiet');\n      if (opts?.okMsg)"));
  check('useTaskCard.ts: edit — space_move_confirm → відбиток', hook.includes("code === 'space_move_confirm' && st === 409"));
  // Л7: термін — dueIso (з поясом), «Прибрати» → null; дні ≥ 40.
  const ds = sh['DueSheet.tsx'];
  check('DueSheet.tsx: збереження — dueIso', ds.includes('save({ due_at: dueIso(day, time) })') && ds.includes('save({ due_at: null })'));
  check('DueSheet.tsx: «Прибрати» — лише коли термін є', ds.includes('{dueAt ? ('));
  check('DueSheet.tsx: день — ≥ 40', ds.includes('const DAY = 40;'));
  check('DueSheet.tsx: Modal + scrim', ds.includes('<Modal') && ds.includes('c.scrim'));
  // Л6: пошук клієнта — від 2 знаків, 300 мс, стара відповідь — геть; простір — підтвердження переносу.
  const cs = sh['ClientSheet.tsx'];
  check('ClientSheet.tsx: 2 знаки, 300 мс, seq', cs.includes('text.length < 2') && cs.includes('const PAUSE = 300;') && cs.includes('if (my === seq.current)'));
  const ss = sh['SpaceSheet.tsx'];
  check('SpaceSheet.tsx: перенос — лише після «Перенести»', ss.includes("{ text: 'Перенести', onPress: () => send({ space_id: body.space_id, confirm_space_move: fp }) }")
    && ss.split('confirm_space_move:').length - 1 === 1);
  const tf = sh['TagsField.tsx'];
  check('TagsField.tsx: підказки — від 1 знака, 300 мс, seq', tf.includes('q.length < 1') && tf.includes('const PAUSE = 300;') && tf.includes('if (my === seq.current)'));
  check('TagsField.tsx: правка — через edit', tf.includes('edit((t) => addTag(t, taskId, tag))') && tf.includes('edit((t) => removeTag(t, taskId, tag))'));
  // Аркуші: помилка — текст, аркуш лишається (onClose лише при null).
  for (const f of ['DueSheet.tsx', 'PlanSheet.tsx', 'ClientSheet.tsx', 'SpaceSheet.tsx']) {
    check(`${f}: закривається лише при успіху`, sh[f].includes('if (r === null) onClose();'));
  }
  check('taskEdit.ts: без RN і expo', !/from 'react|from 'expo|from '@/.test(ed));
  // Л16 / Л13: тексти дослівно.
  const ui = tk + Object.values(sh).join('') + ed;
  for (const x of ['"Змінити"', 'label="Зберегти"', 'label="Скасувати"', '>Прибрати<', '>Термін<', "'Сьогодні'", "'Завтра'", "'Наступного понеділка'",
    "'Через тиждень'", '"Попередній місяць"', '"Наступний місяць"', "'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Нд'", '>Час<', "'Без часу'",
    '`Зберегти · ${saveLabel(day, time)}`', '>Години<', '>Хвилини<', 'label="Важливе"', 'label="З прийняттям"', '"Пошук клієнта"', '>Без клієнта<',
    '"Пошук простору"', '>Без простору<', "'Перенести завдання?'", "'Після переносу частина людей може втратити доступ до завдання.'", "'Перенести'",
    '>+ Тег<', '`Прибрати тег ${tag}`',
    "'Немає права на цю зміну.'", "'Назва — від 1 до 500 знаків.'", "'Не вдалося розібрати термін.'", "'План — ціле число хвилин, більше нуля.'",
    "'Тег — від 1 до 50 знаків.'", "'Цей клієнт не підходить для простору завдання.'", "'Обслуговування клієнта зупинено.'", "'Простір в архіві.'",
    "'Завдання на прийнятті — прийняття зараз не змінити.'", "'Завдання щойно змінили — картку оновлено.'", "'Не вдалося зберегти. Спробуй ще раз.'"]) {
    check(`9d А: текст ${x}`, ui.includes(x));
  }
  for (const [f, x] of Object.entries({ ...sh, 'taskEdit.ts': ed })) {
    const all = x.split('console.').length - 1;
    const guarded = x.split('if (__DEV__) console.log(').length - 1;
    check(`${f}: кожен console.log — під __DEV__ (${guarded}/${all})`, all === guarded);
    check(`${f}: без Bearer / Authorization`, !/Bearer|Authorization/.test(x));
  }
}

// MM-9d, частина Б (Л3, Л8–Л13, Л16): люди, «Ще», видалення, свайп вліво.
{
  const noComments = (x: string) => x.replace(/^\s*\/\/.*$/gm, '');
  const tk = noComments(read('src/screens/TaskScreen.tsx'));
  const ms = read('src/screens/TaskMoreSheet.tsx');
  const ts = read('src/screens/TasksScreen.tsx');
  const pp = read('src/screens/PeoplePicker.tsx');
  const ta = read('src/tasks/tasksApi.ts');
  const tp = read('src/tasks/TasksProvider.tsx');
  const hook = read('src/tasks/useTaskCard.ts');
  check('TaskMoreSheet.tsx на місці', SCREENS.includes('TaskMoreSheet.tsx'));
  // Л8, Л12: люди — під perms.*.
  for (const g of ["onPress={perms.assignee && canPick ? () => open('assignee') : undefined}", "onPress={perms.acceptor ? () => open('acceptor') : undefined}",
    "onAdd={perms.addCollaborator && canPick ? () => setEditor('collaborator') : undefined}", "onAdd={perms.addWatcher && canPick ? () => setEditor('watcher') : undefined}",
    "{editor === 'assignee' && perms.assignee ? (", "{editor === 'acceptor' && perms.acceptor ? (", "{editor === 'transfer' && perms.transferAuthor ? (",
    "{editor === 'collaborator' && perms.addCollaborator ? (", "{editor === 'watcher' && perms.addWatcher ? ("]) {
    check(`TaskScreen.tsx: люди під ${g}`, tk.includes(g));
  }
  check('TaskScreen.tsx: прибрати співвиконавця — не зовнішньому', tk.includes('canRemove={(x) => !t.external && (perms.removeOther || x.id === meId)}'));
  check('TaskScreen.tsx: прибрати спостерігача — removeOther, я або removable', tk.includes('canRemove={(x) => perms.removeOther || x.id === meId || x.removable}'));
  check('TaskScreen.tsx: зовнішній — кандидати з простору (source)', tk.includes('const source = t.members ?? undefined;') && tk.includes('const canPick = !t.external || t.members !== null;'));
  check('TaskScreen.tsx: співвиконавців і приймаючого — без source (зовнішньому закрито)', !/title="Співвиконавці" source=|title="Приймає" single source=/.test(tk));
  check('TaskScreen.tsx: кілька людей — по одному, послідовно', tk.includes('for (const uid of ids) await addRole(tk, card.id, role, String(uid));'));
  check('TaskScreen.tsx: «Ще» — у заголовку, лише коли є пункт', tk.includes('headerRight: more ? () => (') && tk.includes('accessibilityLabel="Ще"')
    && tk.includes('name="ellipsis-horizontal"') && tk.includes('const more = !card.partial && hasMore(perms, card.myRoles);'));
  check('TaskScreen.tsx: «Перестати стежити» — removeRole(…, watcher, meId)', tk.includes("removeRole(tk, card.id, 'watcher', meId)"));
  check('TaskScreen.tsx: видалення — askDelete, remove, назад', tk.includes('void askDelete().then((yes) => {') && tk.includes('void t.remove().then((r) => {'));
  check('TaskScreen.tsx: без прямих викликів API', !/session\.authed|request\(/.test(tk));
  // Л9: пункти «Ще» — лише з правом.
  const msCode = noComments(ms);
  check('TaskMoreSheet.tsx: «Видалити завдання» лише під perms.delete', msCode.split('Видалити завдання"').length - 1 === 1
    && msCode.includes('{perms.delete ? <Item label="Видалити завдання" danger'));
  check('TaskMoreSheet.tsx: «Передати постановника» — perms.transferAuthor', msCode.includes('{perms.transferAuthor ? <Item label="Передати постановника"'));
  check('TaskMoreSheet.tsx: «Вийти зі співвиконавців» — perms.leaveCollaborator', msCode.includes('{perms.leaveCollaborator ? <Item label="Вийти зі співвиконавців"'));
  check('TaskMoreSheet.tsx: «Стежити» — без ролей, «Перестати стежити» — спостерігач', msCode.includes('{myRoles.length === 0 ? <Item label="Стежити"')
    && msCode.includes("{myRoles.includes('watcher') ? <Item label=\"Перестати стежити\""));
  check('TaskMoreSheet.tsx: Modal + scrim', ms.includes('<Modal') && ms.includes('c.scrim'));
  // Л11: свайп вліво — під canSwipeDue; «Термін» → DueSheet, «Ще» → RowMoreSheet; запит — через провайдер.
  check('TasksScreen.tsx: renderRightActions під canSwipeDue', ts.includes('renderRightActions={canDue ? () => (') && ts.includes('canDue={canSwipeDue(item, meId, external)}')
    && ts.split('renderRightActions').length - 1 === 1);
  check('TasksScreen.tsx: вліво — не статус (вправо — без змін)', ts.includes('if (d !== SwipeDirection.RIGHT) return;') && ts.includes('if (action) onStatus(row);'));
  check('TasksScreen.tsx: «Термін» і «Ще» — дії для читача екрана', ts.includes("{ name: 'due', label: 'Термін' }, { name: 'more', label: 'Ще' }"));
  check('TasksScreen.tsx: DueSheet і RowMoreSheet', ts.includes('<DueSheet title={dueRow.title}') && ts.includes('<RowMoreSheet row={moreRow}'));
  check('TasksScreen.tsx: правка — latest.current.editRow', ts.includes('latest.current.editRow(id, body)'));
  check('TasksProvider.tsx: editRow — без повтору, рядок — noteCard', tp.includes("if (!signedInRef.current || busy.current.has(id)) return '';") && tp.includes('noteCard(card);'));
  check('TasksProvider.tsx: dropRow — геть зі списку', tp.includes('setItems((cur) => (cur ? cur.filter((r) => r.id !== id) : cur));'));
  check('useTaskCard.ts: remove → dropRow', hook.includes('tasksRef.current.dropRow(forId);'));
  // Л8: PeoplePicker — source необов'язковий; без нього — searchUsers, як було.
  check('PeoplePicker.tsx: source?: необов\'язковий', pp.includes('source?: (q: string) => Promise<FoundUser[]>;')
    && pp.includes('const find = source ? source(text) : session.authed((t) => searchUsers(t, text))'));
  // Л3, Л10: маршрути ролей і видалення — лише в tasksApi.ts; DELETE /work-items — лише там.
  const srcAll = fs.readdirSync(new URL('../src/', import.meta.url), { recursive: true }).map((f) => f.replace(/\\/g, '/')).filter((f) => /\.(ts|tsx)$/.test(f));
  for (const x of ['/assignee', '/acceptor', '/roles', '/author', '/leave-collaborator', '/members']) {
    const where = srcAll.filter((f) => f !== 'tasks/tasksApi.ts' && noComments(read('src/' + f)).includes(x));
    check(`src: ${x} — лише в tasks/tasksApi.ts (${where.join(',')})`, where.length === 0 && ta.includes(x));
  }
  // MM-9e: + список і пункт чек-листа, файл завдання.
  check('tasksApi.ts: DELETE — теги, ролі, картка, список, пункт, файл (6)', ta.split("method: 'DELETE'").length - 1 === 6);
  const delWhere = srcAll.filter((f) => f !== 'tasks/tasksApi.ts' && /method: 'DELETE'/.test(read('src/' + f)) && read('src/' + f).includes('work-items'));
  check(`src: DELETE для /work-items/ — лише в tasksApi.ts (${delWhere.join(',')})`, delWhere.length === 0);
  check('tasksApi.ts: роль у шляху — лише collaborator | watcher', ta.includes("export type ExtraRole = 'collaborator' | 'watcher';"));
  // Л16: тексти дослівно.
  const ui = tk + ms + ts;
  for (const x of ['>+ Додати<', '`Прибрати ${p.name}`', '"Ще"', '"Стежити"', '"Перестати стежити"', '"Вийти зі співвиконавців"', '"Передати постановника"',
    "'Стати спостерігачем'", "'Вийти із завдання'", '"Видалити завдання"', "'Видалити завдання?'", "'Завдання зникне зі списків. Обговорення лишиться.'",
    "'Видалити'", '"Відкрити"', "'Позначити важливим'", "'Зняти позначку важливого'", '"Термін"', 'title="Відповідальний"', 'title="Приймає"']) {
    check(`9d Б: текст ${x}`, ui.includes(x));
  }
  for (const [f, x] of Object.entries({ 'TaskMoreSheet.tsx': ms, 'TasksProvider.tsx': tp, 'useTaskCard.ts': hook })) {
    const all = x.split('console.').length - 1;
    const guarded = x.split('if (__DEV__) console.log(').length - 1;
    check(`${f}: кожен console.log — під __DEV__ (${guarded}/${all})`, all === guarded);
  }
}

// MM-9e, частина А (Л1–Л7, Л11–Л14, Л16): ключ наміру й чек-листи.
{
  const noComments = (x: string) => x.replace(/^\s*\/\/.*$/gm, '');
  const srcAll = fs.readdirSync(new URL('../src/', import.meta.url), { recursive: true }).map((f) => f.replace(/\\/g, '/')).filter((f) => /\.(ts|tsx)$/.test(f));
  const ta = noComments(read('src/tasks/tasksApi.ts'));
  const ik = read('src/tasks/intentKey.ts');
  const tp = read('src/tasks/useTaskParts.ts');
  const hook = read('src/tasks/useTaskCard.ts');
  const cb = src['ChecklistBlock.tsx'] ?? '';
  const cbCode = noComments(cb);
  const tk = noComments(src['TaskScreen.tsx'] ?? '');
  check('ChecklistBlock.tsx на місці', SCREENS.includes('ChecklistBlock.tsx'));
  // Л6: маршрути чек-листів — лише в tasksApi.ts; методи — рівно за контрактом.
  for (const x of ['/checklists', '/checklist/']) {
    const where = srcAll.filter((f) => f !== 'tasks/tasksApi.ts' && noComments(read('src/' + f)).includes(x));
    check(`src: ${x} — лише в tasks/tasksApi.ts (${where.join(',')})`, where.length === 0 && ta.includes(x));
  }
  const fnBody = (name: string) => { const at = ta.indexOf(`export function ${name}(`); return at < 0 ? '' : ta.slice(at, ta.indexOf('\n}', at)); };
  check('tasksApi.ts: addChecklist — POST /checklists, client_key, title лише непорожня', fnBody('addChecklist').includes("/checklists`, { method: 'POST'")
    && fnBody('addChecklist').includes("const body: { title?: string; client_key: string } = { client_key: key };")
    && fnBody('addChecklist').includes("if (title !== null && title !== '') body.title = title;"));
  check('tasksApi.ts: renameChecklist — PATCH { title }', fnBody('renameChecklist').includes("{ method: 'PATCH', token, body: { title } }"));
  check('tasksApi.ts: deleteChecklist — DELETE', fnBody('deleteChecklist').includes("{ method: 'DELETE', token }"));
  check('tasksApi.ts: addChecklistItem — POST …/items з client_key', fnBody('addChecklistItem').includes("/items`, { method: 'POST', token, body: { title, client_key: key } }"));
  check('tasksApi.ts: пункт — /checklist/:itemId (однина) PATCH і DELETE', fnBody('patchChecklistItem').includes("/checklist/${encodeURIComponent(itemId)}`, { method: 'PATCH'")
    && fnBody('deleteChecklistItem').includes("/checklist/${encodeURIComponent(itemId)}`, { method: 'DELETE'"));
  // client_key — у src/tasks і екранах завдань лише в tasksApi.ts (код без коментарів).
  // MM-9f: коди відмов (bad_client_key, client_key_conflict) — тексти taskCreate.ts, не поле запиту.
  const taskFiles = srcAll.filter((f) => f.startsWith('tasks/') || /^screens\/(Task|Checklist|Parent|QuickTask)/.test(f));
  const ck = taskFiles.filter((f) => f !== 'tasks/tasksApi.ts' && /(?<!bad_)client_key(?!_)/.test(noComments(read('src/' + f))));
  check(`src/tasks і екрани завдань: client_key — лише в tasksApi.ts (${ck.join(',')})`, ck.length === 0 && ta.includes('client_key'));
  // ⛔ TimeWork, галузевий шар, inline-завантаження, ready_ids.
  for (const x of ['timework', 'agreed-hours', 'by-timework', 'ready_ids']) check(`tasksApi.ts: без ${x}`, !ta.includes(x));
  check('tasksApi.ts: ?inline=1 — лише в адресах читання (не в POST)', !/inline=1[^\n]*method: 'POST'|method: 'POST'[^\n]*inline=1/.test(ta));
  // Л2: ключ наміру — без RN; UUID — лише з sendCore.
  check('intentKey.ts: без RN і expo', !/from 'react|from 'expo|from '@/.test(ik));
  check('intentKey.ts: uuidV4, retryWait, RETRY_PAUSE_MS — з sendCore', ik.includes("import { RETRY_PAUSE_MS, retryWait, uuidV4 } from '../messenger/sendCore.ts';"));
  check('intentKey.ts: AUTO_RETRIES = 2', ik.includes('export const AUTO_RETRIES = 2;'));
  const own = srcAll.filter((f) => f.startsWith('tasks/') && /function uuid|Math\.random|crypto\./.test(noComments(read('src/' + f))));
  check(`src/tasks: власного генератора UUID немає (${own.join(',')})`, own.length === 0);
  const uu = srcAll.filter((f) => f.startsWith('tasks/') && noComments(read('src/' + f)).includes('uuidV4'));
  check(`src/tasks: uuidV4 — лише в intentKey.ts з sendCore (${uu.join(',')})`, uu.length === 1 && uu[0] === 'tasks/intentKey.ts');
  // Л3: create — тихий повтор лише за keyOutcome 'retry', ≤ AUTO_RETRIES, пауза retryWait; conflict — reload і намір недійсний.
  check('useTaskParts.ts: повтори — for ≤ AUTO_RETRIES, пауза retryWait', tp.includes('for (let attempt = 0; attempt <= AUTO_RETRIES; attempt++) {')
    && tp.includes('if (attempt > 0) await sleep(retryWait(last, Date.now()));'));
  check('useTaskParts.ts: повтор — лише retry; той самий ключ', tp.split('continue;').length - 1 === 1 && tp.includes("if (out === 'retry') continue;")
    && tp.includes('fn(tk, intent.key)'));
  check('useTaskParts.ts: conflict — reload, намір недійсний, EDIT_FALLBACK', tp.includes('dead.current.add(intent.key);') && tp.includes('void tRef.current.reload();')
    && tp.includes('return EDIT_FALLBACK;'));
  check('useTaskParts.ts: вичерпано — NO_LINK', tp.includes('return NO_LINK;'));
  check('useTaskParts.ts: той самий намір у дорозі — ігнорується', tp.includes("if (inflight.current.has(intent.key) || dead.current.has(intent.key)) return '';"));
  check('useTaskParts.ts: act — без повтору, замок', tp.includes("if (locks.current.has(lock)) return '';") && tp.split('session.authed(').length - 1 === 2);
  check('useTaskParts.ts: без AsyncStorage і GET картки', !/AsyncStorage|getWorkItem/.test(noComments(tp)));
  check('useTaskParts.ts: відповідь — у картку (patchCard)', tp.includes("tRef.current.patchCard((c) => ({ ...c, checklists: list }))")
    && tp.includes("tRef.current.patchCard((c) => ({ ...c, files: list }))"));
  check('useTaskCard.ts: patchCard — putCard, setCard, noteCard', hook.includes('const patchCard = useCallback((fn: (c: TaskCard) => TaskCard) => {')
    && hook.includes('    putCard(next.id, next);\n    setCard(next);\n    tasksRef.current.noteCard(next);'));
  // Л7, Л11, Л12: відмітка — під perms.tick, тілом рівно { is_done }; правка й додавання — під perms.checklist.
  check('ChecklistBlock.tsx: відмітка — під perms.tick', cbCode.includes('{perms.tick ? (') && cbCode.includes('if (!perms.tick || ticking.current.has(it.id)) return;'));
  check('ChecklistBlock.tsx: тіло відмітки — рівно { is_done }', cbCode.includes('patchChecklistItem(tk, taskId, it.id, { is_done: v })')
    && cbCode.split('is_done').length - 1 === 1);
  check('ChecklistBlock.tsx: відмітка — оптимістично, при відмові — назад', cbCode.includes('setPending((p) => ({ ...p, [it.id]: v }));')
    && cbCode.includes('setPending((p) => { const n = { ...p }; delete n[it.id]; return n; });'));
  check('ChecklistBlock.tsx: checkbox ≥ minTouch, роль і стан', cbCode.includes('boxTouch: { minWidth: minTouch, minHeight: minTouch')
    && cbCode.includes('accessibilityRole="checkbox" accessibilityState={{ checked: d }}'));
  check('ChecklistBlock.tsx: правка, «+ Пункт», «+ Чек-лист», аркуш — під perms.checklist', cbCode.split(') : perms.checklist ? (').length - 1 === 2
    && cbCode.split('{perms.checklist ? (').length - 1 === 2
    && cbCode.indexOf('{perms.checklist ? (') < cbCode.indexOf('>+ Чек-лист<')
    && cbCode.lastIndexOf('{perms.checklist ? (') < cbCode.indexOf('>+ Пункт<'));
  check('ChecklistBlock.tsx: без права й без списків — блоку немає', cbCode.includes('if (card.checklists.length === 0 && !perms.checklist) return null;'));
  check('ChecklistBlock.tsx: створення — parts.create з intentFor(parts.keep(…))', cbCode.split('intentFor(parts.keep(intent.current), ').length - 1 === 2
    && cbCode.includes('`checklists:${card.id}`') && cbCode.includes('`items:${taskId}:${cl.id}`')
    && cbCode.includes('parts.create(it, (tk, key) => addChecklist(') && cbCode.includes('parts.create(it, (tk, key) => addChecklistItem('));
  check('ChecklistBlock.tsx: «+ Пункт» — autoFocus, done, blurOnSubmit={false}', cbCode.includes('autoFocus') && cbCode.includes('returnKeyType="done"')
    && cbCode.includes('blurOnSubmit={false}') && cbCode.includes('input.current?.focus();'));
  check('ChecklistBlock.tsx: «Вгору» / «Вниз» — reorderPatches, послідовно, перечитати при помилці', cbCode.includes('const patches = reorderPatches(cl.items, id, dir);')
    && cbCode.includes('for (const p of patches) last = await patchChecklistItem(') && cbCode.includes('{ rereadOnError: true }'));
  check('ChecklistBlock.tsx: «Вгору» не для першого, «Вниз» не для останнього', cbCode.includes('{menuItem > 0 ? <Item label="Вгору"')
    && cbCode.includes('{menuItem < cl.items.length - 1 ? <Item label="Вниз"'));
  check('ChecklistBlock.tsx: Alert — лише підтвердження видалення списку', cbCode.split('Alert.alert(').length - 1 === 1
    && cbCode.includes("Alert.alert('Видалити чек-лист?', 'Разом з усіма пунктами.'"));
  check('ChecklistBlock.tsx: PATCH / DELETE — лише parts.act', !/session\.authed|request\(/.test(cbCode) && cbCode.split('parts.act(').length - 1 === 5);
  check('ChecklistBlock.tsx: Sheet / Item — з TaskMoreSheet', cbCode.includes("import { Item, Sheet } from './TaskMoreSheet';")
    && (src['TaskMoreSheet.tsx'] ?? '').includes('export function Sheet(') && (src['TaskMoreSheet.tsx'] ?? '').includes('export function Item('));
  check('TaskScreen.tsx: чек-листи — ChecklistBlock, parts = useTaskParts(t)', tk.includes('<ChecklistBlock card={card} parts={parts} />')
    && tk.includes('const parts = useTaskParts(t);') && !tk.includes('ChecklistView'));
  // Л16: тексти дослівно.
  for (const x of ['>+ Пункт<', '>+ Чек-лист<', '"Назва чек-листа"', 'label="Додати"', "'Перейменувати'", 'label="Перейменувати"', '"Перейменувати список"',
    "'Вгору'", "'Вниз'", '"Видалити пункт"', '"Видалити список"', "'Видалити чек-лист?'", "'Разом з усіма пунктами.'", "'Скасувати'", "'Видалити'",
    'label="Зберегти"', 'label="Скасувати"', "'Чек-лист'"]) {
    check(`9e А: текст ${x}`, cb.includes(x));
  }
  for (const [f, x] of Object.entries({ 'intentKey.ts': ik, 'useTaskParts.ts': tp, 'ChecklistBlock.tsx': cb })) {
    const all = x.split('console.').length - 1;
    const guarded = x.split('if (__DEV__) console.log(').length - 1;
    check(`${f}: кожен console.log — під __DEV__ (${guarded}/${all})`, all === guarded);
    check(`${f}: без Bearer / Authorization`, !/Bearer|Authorization/.test(x));
  }
}

// MM-9e, частина Б (Л6, Л8–Л14, Л16): файли, історія, батьківське.
{
  const noComments = (x: string) => x.replace(/^\s*\/\/.*$/gm, '');
  const srcAll = fs.readdirSync(new URL('../src/', import.meta.url), { recursive: true }).map((f) => f.replace(/\\/g, '/')).filter((f) => /\.(ts|tsx)$/.test(f));
  const ta = noComments(read('src/tasks/tasksApi.ts'));
  const fb = src['TaskFilesBlock.tsx'] ?? '';
  const fbCode = noComments(fb);
  const hs = src['TaskHistoryScreen.tsx'] ?? '';
  const hsCode = noComments(hs);
  const ps = src['ParentSheet.tsx'] ?? '';
  const psCode = noComments(ps);
  const ms = noComments(src['TaskMoreSheet.tsx'] ?? '');
  const tk = noComments(src['TaskScreen.tsx'] ?? '');
  const cb = noComments(src['ChecklistBlock.tsx'] ?? '');
  check('TaskFilesBlock.tsx, TaskHistoryScreen.tsx, ParentSheet.tsx на місці', ['TaskFilesBlock.tsx', 'TaskHistoryScreen.tsx', 'ParentSheet.tsx'].every((x) => SCREENS.includes(x)));
  // Л6: файли й історія — лише в tasksApi.ts.
  const fnBody = (name: string) => { const at = ta.indexOf(`export function ${name}(`); return at < 0 ? '' : ta.slice(at, ta.indexOf('\n}', at)); };
  check('tasksApi.ts: uploadTaskFiles — requestForm, client_key + files, POST …/attachments', fnBody('uploadTaskFiles').includes("const parts: FormPart[] = [{ name: 'client_key', value: key }];")
    && fnBody('uploadTaskFiles').includes("parts.push({ name: 'files', file: { uri: f.uri, name: f.name, mime: f.mime } })")
    && fnBody('uploadTaskFiles').includes('/attachments`, parts, { token, onProgress })'));
  check('tasksApi.ts: renameTaskFile — PATCH { name }', fnBody('renameTaskFile').includes("{ method: 'PATCH', token, body: { name } }"));
  check('tasksApi.ts: deleteTaskFile — DELETE', fnBody('deleteTaskFile').includes("{ method: 'DELETE', token }"));
  check('tasksApi.ts: getTaskHistory — limit і offset', fnBody('getTaskHistory').includes('/history?limit=${limit}&offset=${offset}`, { token }'));
  const up = srcAll.filter((f) => f !== 'tasks/tasksApi.ts' && /requestForm\(/.test(noComments(read('src/' + f))) && read('src/' + f).includes('work-items'));
  check(`src: завантаження файлів завдання — лише в tasksApi.ts (${up.join(',')})`, up.length === 0);
  const attMut = srcAll.filter((f) => f !== 'tasks/tasksApi.ts' && /\/attachments/.test(noComments(read('src/' + f))) && /method: '(POST|PATCH|DELETE)'/.test(read('src/' + f))
    && read('src/' + f).includes('work-items'));
  check(`src: /attachments з POST / PATCH / DELETE — лише в tasksApi.ts (${attMut.join(',')})`, attMut.length === 0);
  // MM-9g (Л8): + uploadInlineImage — рівно двічі.
  check('tasksApi.ts: requestForm — рівно двічі (uploadTaskFiles, uploadInlineImage)', ta.split('requestForm(').length - 1 === 2);
  // Л8, Л11, Л12: «+ Файл» — під perms.attach; дії з файлом — під canManage.
  check('TaskFilesBlock.tsx: «+ Файл» і AttachSheet — під perms.attach', fbCode.includes('const canAttach = card.perms.attach;')
    && fbCode.includes('{canAttach ? (') && fbCode.includes('{attach && canAttach ? <AttachSheet') && fbCode.indexOf('{canAttach ? (') < fbCode.indexOf('>+ Файл<'));
  check('TaskFilesBlock.tsx: дії з файлом — під canManage', fbCode.includes('onMore={f.canManage ? () => setMenu(f) : undefined}')
    && fbCode.includes('{menu && menu.canManage ? (') && fbCode.includes('{onMore ? (') && fbCode.includes('onLongPress={onMore}'));
  check('TaskFilesBlock.tsx: вибір — pickMedia(MAX_PICKED) / takePhoto / pickFiles, addPicked', fbCode.includes("kind === 'media' ? pickMedia(MAX_PICKED) : kind === 'camera' ? takePhoto() : pickFiles()")
    && fbCode.includes('const { list, dropped } = addPicked([], r.files);'));
  check('TaskFilesBlock.tsx: пачка — один намір на вибір', fbCode.includes("const intent = intentFor(null, `files:${taskId}`, list.map((f) => f.uri).join('\\n'));"));
  check('TaskFilesBlock.tsx: по одній пачці в дорозі', fbCode.includes("if (queue.some((b) => b.status === 'sending')) return;"));
  check('TaskFilesBlock.tsx: «Спробувати ще» — ті самі файли й ключ', fbCode.includes("onRetry={() => patch(b.intent.key, (x) => ({ ...x, status: 'waiting', reason: null }))}"));
  check('TaskFilesBlock.tsx: завантаження — parts.create, applyFiles', fbCode.includes('void parts.create(next.intent, (tk, k) => {')
    && fbCode.includes('return uploadTaskFiles(tk, taskId, next.files, k, onProgress(k));') && fbCode.includes('}, parts.applyFiles).then((r) => {'));
  check('TaskFilesBlock.tsx: conflict — пачку геть, текст', fbCode.includes('if (parts.keep(next.intent) === null) {'));
  check('TaskFilesBlock.tsx: прогрес — ≥ 200 мс і ≥ 1 %', fbCode.includes('const PROGRESS_MS = 200;') && fbCode.includes('Math.abs(p - last.p) < 0.01'));
  check('TaskFilesBlock.tsx: успіх — пачку геть (посилань на файли не тримаємо)', fbCode.includes('if (r === null) { setQueue((q) => q.filter((b) => b.intent.key !== key)); return; }'));
  check('TaskFilesBlock.tsx: файли — лише кеш (без FileSystem / MediaLibrary / documentDirectory)', !/FileSystem|MediaLibrary|documentDirectory|AsyncStorage/.test(fbCode));
  check('TaskFilesBlock.tsx: PATCH / DELETE — лише parts.act', fbCode.split('parts.act(').length - 1 === 2 && !/session\.authed|request\(/.test(fbCode));
  // MM-9h2: розбір розширення — splitExt з ядра; «Зберегти» — за renameStem.
  check('TaskFilesBlock.tsx: перейменування — виділено ім\'я без розширення; «Зберегти» неактивна', fbCode.includes("const { base, ext } = splitExt(f.original_filename ?? '');")
    && fbCode.includes("disabled={stem === '' || stem === base}"));
  // client_key — три маршрути, усі через parts.create. MM-9f: + createWorkItem (через useTaskCreate / withRetries) — 5 входжень.
  check('create( для трьох маршрутів з client_key', cb.split('parts.create(').length - 1 === 2 && fbCode.split('parts.create(').length - 1 === 1
    // MM-9g (Л8): + поле client_key у uploadInlineImage — 6 (без коментарів).
    && (ta.match(/client_key/g) ?? []).length === 6);
  // Л9: «Історія» — «Ще» під perms.history; екран — getTaskHistory сторінками по 50; фраза — з discussion.ts.
  check('TaskMoreSheet.tsx: «Історія» — під perms.history', ms.includes('{perms.history ? <Item label="Історія" onPress={() => pick(\'history\')} /> : null}')
    && ms.split('"Історія"').length - 1 === 1);
  check('TaskMoreSheet.tsx: «Змінити батьківське» — під perms.parent', ms.includes('{perms.parent ? <Item label="Змінити батьківське" onPress={() => pick(\'parent\')} /> : null}')
    && ms.split('"Змінити батьківське"').length - 1 === 1);
  check('TaskMoreSheet.tsx: hasMore — з history і parent', ms.includes('|| perms.history || perms.parent;'));
  check('TaskScreen.tsx: «Історія» → /task-history/<id>', tk.includes("else if (a === 'history') router.push(`/task-history/${card.id}`);"));
  check('TaskHistoryScreen.tsx: сторінки по 50 — getTaskHistory, has_more, жест — з першої', hsCode.includes('const PAGE = 50;')
    && hsCode.includes('getTaskHistory(t, id, PAGE, from)') && hsCode.includes('if (more && !loading) void load(next);') && hsCode.includes('onRefresh={() => void load(0)}'));
  check('TaskHistoryScreen.tsx: фраза — historyPhrase з discussion.ts (своєї немає)', hsCode.includes("import { historyPhrase, parseHistoryPage, type HistoryEntry } from '../tasks/discussion';")
    && hsCode.includes('historyPhrase(item.e.row)') && !/switch \(|'Назва: '|Додано файл/.test(hsCode));
  check('TaskHistoryScreen.tsx: дні й час — dayLabel / clockLabel з threadCore', hsCode.includes("import { clockLabel, dayLabel } from '../messenger/threadCore';"));
  check('TaskHistoryScreen.tsx: 403 / 404 — «не знайдено або не видно»', hsCode.includes("setError(st === 403 || st === 404 ? 'hidden' : 'load');"));
  check('маршрут task-history/[id] — тонка обгортка', ROUTES.includes('task-history/[id].tsx') && (route['task-history/[id].tsx'] ?? '').includes('/^[1-9][0-9]{0,15}$/.test(raw) ? raw : null'));
  check('_layout.tsx: Stack.Screen task-history/[id] — «Історія», після task-chat', /name="task-history\/\[id\]"\s*options=\{\{\s*title: 'Історія'/.test(route['_layout.tsx'])
    && route['_layout.tsx'].indexOf('name="task-chat/[id]"') < route['_layout.tsx'].indexOf('name="task-history/[id]"'));
  const fp = read('src/tasks/discussion.ts');
  check('discussion.ts: historyPhrase / historyActor — експорт, changeText через них', fp.includes('export function historyPhrase(r: Row): string {')
    && fp.includes('export function historyActor(kind: unknown, name: unknown): string {') && fp.includes('phrases.push(historyPhrase({')
    && fp.includes('return `${historyActor(data.actor_kind, data.actor_name)}: ${phrases.join(\'; \')}`;') && !fp.includes('function phrase('));
  // Л10: батьківське — під perms.parent; пошук — наявний список; без автоповтору (t.edit).
  check('TaskScreen.tsx: ParentSheet — під perms.parent, PATCH parent_id через t.edit', tk.includes("{editor === 'parent' && perms.parent ? (")
    && tk.includes('t.edit((tk) => patchWorkItem(tk, card.id, { parent_id: parentId }))'));
  check('ParentSheet.tsx: пошук — getWorkItems, scope all, open, limit 20, parseList', psCode.includes("scope: 'all', status: 'open'") && psCode.includes('limit: 20, offset: 0')
    && psCode.includes('getWorkItems(t, query(text))') && psCode.includes('parseList(raw).items'));
  check('ParentSheet.tsx: 2 знаки, 300 мс, стара відповідь — геть', psCode.includes('text.length < 2') && psCode.includes('const PAUSE = 300;') && psCode.includes('if (my === seq.current)'));
  check('ParentSheet.tsx: без самого завдання, батька й дітей', psCode.includes('const skip = new Set<string>([card.id, ...(card.parent ? [card.parent.id] : []), ...card.children.map((x) => x.id)]);'));
  check('ParentSheet.tsx: «Без батьківського» — лише коли батько є → null', psCode.includes('{card.parent ? (') && psCode.includes('onPress={() => save(null)}'));
  check('ParentSheet.tsx: закривається лише при успіху', psCode.includes('if (r === null) onClose();'));
  // Л11: зовнішній — без файлів, історії, батьківського (прапорці; UI правил ролей не має).
  for (const [f, x] of Object.entries({ 'TaskFilesBlock.tsx': fbCode, 'ParentSheet.tsx': psCode, 'TaskHistoryScreen.tsx': hsCode, 'ChecklistBlock.tsx': cb })) {
    check(`${f}: без власних правил ролей (external / myRoles / is_external)`, !/\bexternal\b|myRoles|is_external/.test(x));
  }
  // Л16: тексти дослівно.
  const ui = fb + hs + ps + (src['TaskMoreSheet.tsx'] ?? '') + read('src/tasks/taskEdit.ts');
  for (const x of ['>+ Файл<', '"Дії з файлом"', '"Видалити файл"', "'Видалити файл?'", "'Файл зникне із завдання.'", '} і ще ${', "'Не надіслано'", '`Не надіслано. ${',
    '"Історія"', '>Змін ще не було.<', '"Змінити батьківське"', '>Батьківське завдання<', '"Пошук завдання"', '>Без батьківського<', 'label="Спробувати ще"',
    'label="Прибрати"', 'label="Перейменувати"', "'Немає доступу до камери. Дозволь його в налаштуваннях телефона.'", "'За раз — до 10 файлів.'",
    "'Файл завеликий — до 25 МБ.'", "'Не вдалося завантажити файл.'", "'Назва файлу — до 255 знаків, без / і \\\\.'", "'Такий тип файлу не можна додати.'",
    "'Цей файл уже видалено.'", "'Не можна: це завдання — серед підзавдань вибраного.'", "'Не вдалося змінити батьківське завдання.'", "'Цей чек-лист уже видалено.'",
    "'Цей пункт уже видалено.'", 'Завдання не знайдено або тобі його не видно.', '>Не вдалося завантажити.<']) {
    check(`9e Б: текст ${x}`, ui.includes(x));
  }
  check("_layout.tsx: «Історія»", route['_layout.tsx'].includes("title: 'Історія'"));
  for (const [f, x] of Object.entries({ 'TaskFilesBlock.tsx': fb, 'TaskHistoryScreen.tsx': hs, 'ParentSheet.tsx': ps })) {
    const all = x.split('console.').length - 1;
    const guarded = x.split('if (__DEV__) console.log(').length - 1;
    check(`${f}: кожен console.log — під __DEV__ (${guarded}/${all})`, all === guarded);
    check(`${f}: без Bearer / Authorization`, !/Bearer|Authorization/.test(x));
  }
}

// MM-9f (Л2–Л8, Л11–Л16, коміт А): створення завдання — ядро, «Нове завдання», повна форма.
{
  const noComments = (x: string) => x.replace(/^\s*\/\/.*$/gm, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '');
  const ta = read('src/tasks/tasksApi.ts');
  const taCode = noComments(ta);
  const tc = read('src/tasks/taskCreate.ts');
  const uc = read('src/tasks/useTaskCreate.ts');
  const ucCode = noComments(uc);
  const ik = read('src/tasks/intentKey.ts');
  const nw = src['TaskNewScreen.tsx'] ?? '';
  const nwCode = noComments(nw);
  const qs = src['QuickTaskSheet.tsx'] ?? '';
  const qsCode = noComments(qs);
  const ts = noComments(src['TasksScreen.tsx'] ?? '');
  const lay = route['_layout.tsx'] ?? '';
  check('9f: TaskNewScreen.tsx, QuickTaskSheet.tsx, маршрут task-new на місці', nw !== '' && qs !== '' && ROUTES.includes('task-new.tsx'));
  // Л5: createWorkItem — POST /work-items з client_key у тілі.
  const fnBody = (name: string) => { const at = taCode.indexOf(`export function ${name}(`); return at < 0 ? '' : taCode.slice(at, taCode.indexOf('\n}', at)); };
  check('tasksApi.ts: createWorkItem — POST /work-items, тіло + client_key', fnBody('createWorkItem').includes("`${BASE}/work-items`, { method: 'POST', token, body: { ...body, client_key: key } }"));
  for (const x of ['draft_id', 'upload-drafts', 'timework', 'agreed-hours', 'by-timework']) {
    check(`tasksApi.ts: без ${x}`, !taCode.toLowerCase().includes(x));
  }
  // Л3, Л4: цикл повторів — лише withRetries; у хуку власного циклу немає.
  check('intentKey.ts: withRetries — AUTO_RETRIES, retryWait, classify', ik.includes('export async function withRetries<T>(') && ik.includes('for (let attempt = 0; attempt <= AUTO_RETRIES; attempt++)')
    && ik.includes('await opts.sleep(retryWait(last, opts.now()));') && ik.includes("if (out === 'retry') continue;"));
  check('useTaskCreate.ts: лише withRetries (без власного циклу й паузи)', ucCode.includes('await withRetries(') && !/for \(let |while \(|AUTO_RETRIES|retryWait/.test(ucCode));
  check('useTaskCreate.ts: ключ — intentFor(…, createTarget(ctx), formSig(body))', ucCode.includes('intentFor(intent.current, createTarget(ctx), formSig(body))')
    && ucCode.includes('createWorkItem(tk, body, it.key)'));
  check('useTaskCreate.ts: conflict — намір скинуто; fail — лишається', ucCode.includes("if (r.outcome === 'conflict') {\n          intent.current = null;")
    && ucCode.split('intent.current = null;').length - 1 === 2);
  check('useTaskCreate.ts: поки йде — повторний виклик ігнорується', ucCode.includes("if (running.current) return { error: '' };"));
  check('useTaskCreate.ts: теги — лише свому, по одному; далі refresh і refreshCounts', ucCode.includes('if (!external) {') && ucCode.includes('for (const tag of form.tags) {')
    && ucCode.includes('await session.authed((tk) => addTag(tk, id, tag));') && ucCode.includes('void tasksRef.current.refresh();') && ucCode.includes('tasksRef.current.refreshCounts();'));
  check('taskCreate.ts: без RN, expo і AsyncStorage', !/from 'react|from 'expo|from '@|AsyncStorage/.test(noComments(tc)));
  check('useTaskCreate.ts: без AsyncStorage', !/AsyncStorage/.test(ucCode));
  // Л7: кругла кнопка «Нове завдання»; зовнішньому — одразу форма.
  check('TasksScreen.tsx: кругла кнопка «Нове завдання» (styles.fab, add)', ts.includes('accessibilityLabel="Нове завдання"') && ts.includes('[styles.fab, {')
    && ts.includes('<Ionicons name="add" size={28} color={c.onAccent} />'));
  check('TasksScreen.tsx: співробітнику — аркуш, зовнішньому — /task-new', ts.includes("onPress={() => (external ? router.push('/task-new') : setQuick(true))}")
    && ts.includes('{quick ? <QuickTaskSheet onClose={() => setQuick(false)} /> : null}'));
  // MM-9h (Л11): плюс клавіатура, коли відкрита.
  check('TasksScreen.tsx: нижній відступ списку — під кнопку', ts.split('contentContainerStyle={{ paddingBottom: (kb > 0 ? kb : 0) + FAB + theme.space.md * 2 }}').length - 1 === 2);
  check('QuickTaskSheet.tsx: «Усі поля» — putDraft і /task-new', qsCode.includes("putDraft(form);\n    onClose();\n    router.push('/task-new');"));
  check('QuickTaskSheet.tsx: «Створити» — canCreate, успіх — картка', qsCode.includes('disabled={!ready}') && qsCode.includes('router.push(`/task/${r.id}`);'));
  check('QuickTaskSheet.tsx: помилка — текст, введене лишається', qsCode.includes("if ('error' in r) { if (r.error !== '') setFail(r.error); return; }"));
  // Л8: повна форма — маршрут, заголовок, beforeRemove, кнопки.
  check('task-new.tsx: тонка обгортка — ctxFromParams', (route['task-new.tsx'] ?? '').includes('<TaskNewScreen ctx={ctxFromParams(params)} />'));
  check("_layout.tsx: task-new — «Нове завдання»", /name="task-new"\s*options=\{\{\s*title: 'Нове завдання'/.test(lay));
  check('TaskNewScreen.tsx: «Нове підзавдання» для parent', nwCode.includes("title: ctx.kind === 'sub' ? 'Нове підзавдання' : 'Нове завдання'"));
  check('TaskNewScreen.tsx: зовнішньому підзавдання й обговорення — недоступно', nwCode.includes("if (!ctx || (external && (ctx.kind === 'sub' || ctx.kind === 'work_item'))) {"));
  check('TaskNewScreen.tsx: вихід з введеним — beforeRemove, після успіху — без питання', nwCode.includes("navigation.addListener('beforeRemove', (e) => {")
    && nwCode.includes('if (done.current || !dirty.current) return;') && nwCode.includes('done.current = true;\n      router.replace(`/task/${r.id}`);'));
  check('TaskNewScreen.tsx: «Створити» — у заголовку й унизу', nwCode.includes('headerRight: () => createBtn') && nwCode.includes('<Button label="Створити" onPress={create} disabled={!ready} busy={busy} />'));
  check('TaskNewScreen.tsx: поля — спільні з картки', nw.includes("import { Field, PersonChip, Section, SwitchField } from './TaskScreen';")
    && !/function (Field|SwitchField|PersonChip|Section)\(/.test(nwCode));
  check('TaskNewScreen.tsx: простір зовнішнього — required', nwCode.includes('required={external}'));
  check('TaskNewScreen.tsx: З прийняттям — always увімкнено й неактивне', nwCode.includes('value={always || form.needsAcceptance} disabled={always}'));
  // Л11: зовнішньому — лише свої поля; «Клієнт», «Приймає», «Співвиконавці», «План», «Важливе», «Теги» — лише в блоках {!external ? ( … ) : null}.
  const guarded = [...nwCode.matchAll(/\{!external \? \(([\s\S]*?)\) : null\}/g)].map((m) => m[1]).join('\n');
  const open = nwCode.replace(/\{!external \? \(([\s\S]*?)\) : null\}/g, '');
  for (const l of ['label="Клієнт"', 'label="Приймає"', 'label="Співвиконавці"', 'label="План"', 'label="Важливе"', 'label="Теги"']) {
    check(`TaskNewScreen.tsx: ${l} — лише під !external`, guarded.includes(l) && !open.includes(l));
  }
  for (const e of ["editor === 'plan' && !external", "editor === 'client' && !external", "editor === 'acceptor' && !external", "editor === 'collaborator' && !external"]) {
    check(`TaskNewScreen.tsx: ${e}`, nwCode.includes(e));
  }
  check('TaskNewScreen.tsx: «Відповідальний» зовнішньому — лише з chooseAssignee', nwCode.includes('{!external || form.space?.chooseAssignee ? ('));
  check('TaskNewScreen.tsx: люди зовнішнього — учасники простору (getSpaceMembers)', nwCode.includes('if (!external || !spaceId) return undefined;')
    && nwCode.includes('getSpaceMembers(t, spaceId)'));
  // Л6: аркуші 9d — мінімальні зміни.
  const ssh = src['SpaceSheet.tsx'] ?? '';
  check('SpaceSheet.tsx: required ховає «Без простору»; onSave(body, chosen)', ssh.includes('{current && !required ? (') && ssh.includes('void onSave(body, chosen).then((r) => {'));
  check('ClientSheet.tsx: onSave(body, chosen)', (src['ClientSheet.tsx'] ?? '').includes('void onSave({ client_id: id }, chosen).then((r) => {'));
  const tf = src['TagsField.tsx'] ?? '';
  check('TagsField.tsx: local — без запитів, лише local.onChange', tf.includes('local.onChange([...tags, tag]);') && tf.includes('local.onChange(tags.filter((x) => x !== tag));'));
  // Л13, Л16: тексти дослівно.
  const ui = tc + nw + qs + ts + lay;
  for (const x of ["'Нове завдання'", "'Нове підзавдання'", '"Що треба зробити?"', "'Відповідальний: Я'", 'label="Усі поля"', 'label="Створити"', '>Створити<',
    'title="Назва"', '>Прибрати опис<', 'label="Приймає"', "'Відкинути нове завдання?'", "'Введене не збережеться.'", "text: 'Лишитись'", "text: 'Відкинути'",
    "'Завдання створено, але не всі теги додано.'", "'Вибери відповідального.'", "'Цю людину не можна призначити.'", "'Вибери простір.'", "'Простір не знайдено.'",
    "'Повідомлення не знайдено або тобі його не видно.'", "'З цієї розмови не можна створити завдання.'", "'Не вдалося створити підзавдання.'",
    'Завдання недоступне.', '"Без простору"'.slice(1, -1)]) {
    check(`9f А: текст ${x}`, ui.includes(x) || (src['SpaceSheet.tsx'] ?? '').includes(x));
  }
  for (const [f, x] of Object.entries({ 'TaskNewScreen.tsx': nw, 'QuickTaskSheet.tsx': qs, 'taskCreate.ts': tc, 'useTaskCreate.ts': uc, 'task-new.tsx': route['task-new.tsx'] ?? '' })) {
    const all = x.split('console.').length - 1;
    const guardedLogs = x.split('if (__DEV__) console.log(').length - 1;
    check(`${f}: кожен console.log — під __DEV__ (${guardedLogs}/${all})`, all === guardedLogs);
    check(`${f}: без Bearer / Authorization`, !/Bearer|Authorization/.test(x));
  }
}

// MM-9f (Л5, Л9–Л11, Л14, Л16, коміт Б): підзавдання з картки і «Створити завдання» з повідомлення.
{
  const noComments = (x: string) => x.replace(/^\s*\/\/.*$/gm, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '');
  const ta = noComments(read('src/tasks/tasksApi.ts'));
  const tk = noComments(src['TaskScreen.tsx'] ?? '');
  const ma = noComments(src['MessageActions.tsx'] ?? '');
  const ch = noComments(src['ChatScreen.tsx'] ?? '');
  const nw = noComments(src['TaskNewScreen.tsx'] ?? '');
  // Л5: передзаповнення — лише в tasksApi.ts.
  const srcAll = fs.readdirSync(new URL('../src/', import.meta.url), { recursive: true }).map((f) => f.replace(/\\/g, '/')).filter((f) => /\.(ts|tsx)$/.test(f));
  const pf = srcAll.filter((f) => f !== 'tasks/tasksApi.ts' && read('src/' + f).includes('/work-item-subjects'));
  check(`src: /work-item-subjects/prefill — лише в tasks/tasksApi.ts (${pf.join(',')})`, pf.length === 0 && ta.includes('`${BASE}/work-item-subjects/prefill?${q}`'));
  check('tasksApi.ts: getPrefill — type, id, anchor', ta.includes('const q = `type=${type}&id=${encodeURIComponent(id)}&anchor=${encodeURIComponent(anchor)}`;'));
  // Л9: «+ Підзавдання» — лише співробітнику.
  check('TaskScreen.tsx: «+ Підзавдання» — під !t.external', tk.includes('onAdd={!t.external ? () => router.push(`/task-new?parent=${card.id}&parentTitle=${encodeURIComponent(card.title)}`) : undefined}'));
  check('TaskScreen.tsx: розділ «Підзавдання» — порожній лише з onAdd', tk.includes('if (list.length === 0 && !onAdd) return null;') && tk.includes('>+ Підзавдання<'));
  // Л10: «Створити завдання» — лише коли є onCreateTask; після «Переслати».
  check('MessageActions.tsx: рядок — лише з onCreateTask', ma.includes('let actions: Row[] = base;\n  if (onCreateTask) {') && ma.includes("[...base.slice(0, at + 1), 'createTask', ...base.slice(at + 1)]")
    && ma.includes("const CREATE_TASK = { icon: 'checkbox-outline', label: 'Створити завдання' } as const;") && ma.split("'createTask'").length - 1 === 5);
  check('ChatScreen.tsx: from=work_item — лише під !external', ch.split('from=work_item').length - 1 === 1
    && ch.includes('if (task) return !external ? go(`/task-new?from=work_item&id=${task.id}&anchor=${m.id}`) : undefined;'));
  check('ChatScreen.tsx: from=conversation — звичайне повідомлення з id', ch.includes('if (!canReact(m) || !(m.id > 0)) return undefined;')
    && ch.includes('go(`/task-new?from=conversation&id=${convId}&anchor=${m.id}`)'));
  check('ChatScreen.tsx: MessageActions отримує onCreateTask', ch.includes('onCreateTask={createTaskFrom(actionsFor)}'));
  // Л10: форма з from — спершу prefill, стара відповідь — геть, помилка — «Спробувати ще».
  check('TaskNewScreen.tsx: prefill — getPrefill, fromPrefill поверх emptyForm', nw.includes('getPrefill(t, type, id, anchor)') && nw.includes('fromPrefill(raw, init.empty, external)'));
  check('TaskNewScreen.tsx: відповідь для іншого повідомлення — геть (live)', nw.includes('if (!live) return;') && nw.includes('return () => { live = false; };'));
  check('TaskNewScreen.tsx: поля — лише після prefill; «Створити» неактивна до того', nw.includes("{pre === 'ready' ? (<>") && nw.includes("const ready = canCreate(form, external) && pre === 'ready';"));
  check('TaskNewScreen.tsx: помилка prefill — createError і «Спробувати ще»', nw.includes('setPre({ error: createError(') && nw.includes('<Button label="Спробувати ще" variant="secondary" onPress={() => setTick((n) => n + 1)} />'));
  check('TaskNewScreen.tsx: відповідь створення — лише id (subject ігнорується)', !/subject/.test(nw) && !/subject/.test(noComments(read('src/tasks/useTaskCreate.ts'))));
  // Л16: тексти дослівно.
  for (const [x, where] of [['>+ Підзавдання<', tk], ["label: 'Створити завдання'", ma], ['>З повідомлення<', nw]] as const) {
    check(`9f Б: текст ${x}`, where.includes(x));
  }
}

// MM-9g (Л14, коміт А): редактор опису — DOM-компонент, схема, екран правки, панель, картка.
{
  const ed = read('src/richEditor/DescEditor.tsx');
  const schemaSrc = read('src/richEditor/schema.ts');
  const core = read('src/richEditor/docCore.ts');
  const desc = src['TaskDescScreen.tsx'] ?? '';
  const bar = src['EditorToolbar.tsx'] ?? '';
  const card = src['TaskScreen.tsx'];
  check('9g: нові екрани на місці', ['TaskDescScreen.tsx', 'EditorToolbar.tsx'].every((f) => SCREENS.includes(f)));
  check('9g DescEditor: перший рядок — use dom', ed.startsWith("'use dom';"));
  check('9g DescEditor: без react-native', !/from 'react-native/.test(ed));
  check('9g DescEditor: без ../api, ../auth', !/from '\.\.\/(api|auth)/.test(ed));
  check('9g DescEditor: без expo-', !/from 'expo-/.test(ed));
  check('9g DescEditor: без Bearer / Authorization / token', !/Bearer|Authorization|token/.test(ed));
  check('9g DescEditor: без console', !/console\./.test(ed));
  check('9g DescEditor: без useDOMImperativeHandle', !ed.includes('useDOMImperativeHandle'));
  check('9g DescEditor: без мережі (fetch / XMLHttpRequest / http-адрес)', !/fetch\(|XMLHttpRequest|https?:\/\//.test(ed));
  check('9g DescEditor: імпорти — лише React, Tiptap, ./schema, ./docCore', (ed.match(/from '([^']+)'/g) ?? [])
    .every((m) => /from '(react|@tiptap\/[a-z-]+|\.\/schema|\.\/docCore)'/.test(m)));
  check('9g DescEditor: розширення — richTextExtensions + Placeholder', ed.includes('richTextExtensions.map(') && ed.includes('Placeholder.configure({ placeholder })'));
  check('9g DescEditor: підказка згадки — лише коли mentions', ed.includes("x.name === 'mention') return mentions ? mentionExt(ask) : x"));
  check('9g DescEditor: кандидати — від 2 знаків, до 8', ed.includes('query.length < 2') && ed.includes('MENTION_ROWS = 8'));
  check('9g DescEditor: картинка — вузол-перегляд з images', ed.includes('addNodeView()') && ed.includes('imageStore.map[id]'));
  for (const k of ["'bold'", "'italic'", "'underline'", "'strike'", "'code'", "'heading'", "'bulletList'", "'orderedList'", "'blockquote'",
    "'codeBlock'", "'link'", "'mention'", "'image'", "'undo'", "'redo'", "'focus'"]) {
    check(`9g DescEditor: команда ${k}`, ed.includes(`case ${k}:`));
  }
  check('9g DescEditor: посилання — лише isAllowedHref', ed.includes('if (!isAllowedHref(arg)) break;'));
  check('9g schema.ts: без docVar / TaskList / taskList / UniqueID / src:', !/docVar|TaskList|taskList|UniqueID|src:/.test(schemaSrc));
  check('9g schema.ts: без CodeBlockLowlight / docTextExtensions', !/CodeBlockLowlight|docTextExtensions/.test(schemaSrc));
  check('9g schema.ts: без react-native і DOM-компонента', !/react-native|use dom/.test(schemaSrc));
  check('9g schema.ts: шапка — джерело й «діє з»', schemaSrc.includes('web/src/lib/richText/schema.js') && schemaSrc.includes('ce54f2c1')
    && schemaSrc.includes('«діє з»'));
  check('9g docCore.ts: без Tiptap / RN / expo', !/@tiptap|react-native|from 'expo/.test(core));
  // Збереження: PATCH опису — лише через saveBody (description_doc + description_rev); тексту description — ніде.
  check('9g TaskDescScreen: PATCH — patchWorkItem(tk, id, saveBody(doc, rev))', desc.includes('patchWorkItem(tk, id, saveBody(doc, rev))'));
  check('9g saveBody: шле description_rev', core.includes('return { description_doc: isEmptyDoc(doc) ? null : doc, description_rev: rev };'));
  for (const [f, s] of [['docCore.ts', core], ['schema.ts', schemaSrc], ['DescEditor.tsx', ed], ['TaskDescScreen.tsx', desc]]) {
    check(`9g ${f}: без description: (текстом)`, !/[^_]description:/.test(s));
  }
  check('9g TaskDescScreen: версія — при відкритті (card.descriptionRev)', desc.includes('rev: cd.descriptionRev'));
  check('9g TaskDescScreen: 409 description_conflict — Alert з conflictText', desc.includes("code === 'description_conflict' && st === 409")
    && desc.includes('Alert.alert(conflictText(body, new Date())'));
  check('9g TaskDescScreen: «Зберегти мою» — нова версія з картки', desc.includes('void submit(doc, fresh.descriptionRev)'));
  check('9g TaskDescScreen: ⛔ автозбереження (submit лише з save і «Зберегти мою»)', (desc.match(/void submit\(/g) ?? []).length === 2);
  check('9g TaskDescScreen: «Зберегти» неактивна без змін', desc.includes('const canSave = !!opened && dirty && !saving'));
  check('9g TaskDescScreen: dirty — sameDoc з початковим', desc.includes('setDirty(!sameDoc(d, base.current))'));
  check('9g TaskDescScreen: вихід з введеним — beforeRemove', desc.includes("navigation.addListener('beforeRemove'"));
  check('9g TaskDescScreen: завеликий — без запиту', desc.includes('if (docBytes(doc) > DESC_MAX_BYTES) { setFail(DESC_TOO_LARGE); return; }'));
  check('9g TaskDescScreen: невідомі вузли — питання перед правкою', desc.includes('unknownIn(raw).length > 0') && desc.includes('stripUnknown(raw)'));
  check('9g TaskDescScreen: панель над клавіатурою', desc.includes('useKeyboardInset()') && desc.includes('paddingBottom: kb > 0 ? kb : insets.bottom'));
  check('9g TaskDescScreen: без console (крім [desc] під __DEV__, MM-9h)', !/console\./.test(desc.split(DEV_DESC).join('')));
  check('9g TaskDescScreen: dom — flex 1, scrollEnabled', desc.includes("dom={{ style: { flex: 1 }, scrollEnabled: true }}"));
  check('9g EditorToolbar: useKeyboardInset у аркуші посилання, ScrollView horizontal', bar.includes('<ScrollView horizontal') && bar.includes('useKeyboardInset()'));
  check('9g EditorToolbar: «Згадка» — лише коли mentions', bar.includes("{mentions ? btn('Згадка'"));
  check('9g EditorToolbar: адреса без схеми — https://', bar.includes("'https://' + t"));
  // Картка: «Змінити опис» і «+ Опис» — лише під perms.description.
  const dfn = card.slice(card.indexOf('function Description('), card.indexOf('function Children('));
  check('9g TaskScreen: Description — canEdit = card.perms.description', dfn.includes('const canEdit = card.perms.description && !card.partial;'));
  check('9g TaskScreen: «+ Опис» — під if (!canEdit) return null', /if \(!canEdit\) return null;[\s\S]*\+ Опис/.test(dfn));
  check('9g TaskScreen: «Змінити опис» — під canEdit ?', /right=\{canEdit \? \([\s\S]*accessibilityLabel="Змінити опис"/.test(dfn));
  check('9g TaskScreen: «Змінити опис» і «+ Опис» — лише в Description',
    card.split('Змінити опис').length === 2 && card.split('+ Опис').length === 2);
  check('9g TaskScreen: create-outline і /task-desc/', dfn.includes('"create-outline"') && dfn.includes('`/task-desc/${card.id}`'));
  hasRoute('_layout.tsx', ['name="task-desc/[id]"', "title: 'Опис'"]);
  hasRoute('task-desc/[id].tsx', ['<TaskDescScreen', '/^[1-9][0-9]{0,15}$/']);
  // Тексти Л16 (частина А) і Л13.
  for (const x of ['«Немає права на цю зміну.»'.slice(1, -1), 'У описі є елементи, яких застосунок не знає', 'Під час правки їх буде прибрано.', "'Правити'",
    'Відкинути зміни в описі?', "'Введене не збережеться.'", "'Лишитись'", "'Відкинути'", "'Показати нову версію'", "'Зберегти мою'",
    'placeholder="Опис завдання…"', '>Скасувати<', '>Зберегти<']) {
    check(`9g TaskDescScreen: текст ${x}`, desc.includes(x));
  }
  for (const x of ["'Жирний'", "'Курсив'", "'Підкреслений'", "'Закреслений'", "'Заголовок'", "'Звичайний текст'", "'Заголовок 1'", "'Заголовок 2'",
    "'Заголовок 3'", "'Маркований список'", "'Нумерований список'", "'Цитата'", "'Код'", "'Блок коду'", "'Посилання'", '"Адреса посилання"',
    '"Готово"', '"Прибрати посилання"', "'Адреса має починатися з http://, https://, mailto: чи tel:'", "'Згадка'", "'Картинка'",
    "'Скасувати дію'", "'Повторити дію'"]) {
    check(`9g EditorToolbar: текст ${x}`, bar.includes(x));
  }
  for (const x of ['Опис змінено: ', 'Твої зміни ще не збережено.', "'Опис завеликий.'", 'Картинка не з цього завдання — прибери її і збережи ще раз.',
    'Медіора не прийняла опис. Спробуй прибрати незвичне форматування.', 'Медіора зараз не може зберегти опис. Спробуй пізніше.',
    "'Можна вставити лише зображення.'", "'Софі'"]) {
    check(`9g docCore: текст ${x}`, core.includes(x));
  }
}

// MM-9g (Л14, коміт Б): картинки й згадки опису.
{
  const noComments = (x: string) => x.replace(/^\s*\/\/.*$/gm, '');
  const desc = src['TaskDescScreen.tsx'] ?? '';
  const descCode = noComments(desc);
  const ta = noComments(read('src/tasks/tasksApi.ts'));
  const fsh = read('src/media/fileShare.ts');
  const fnOf = (s: string, name: string) => s.slice(s.indexOf(`export function ${name}(`), s.indexOf('\n}\n', s.indexOf(`export function ${name}(`)));
  // ?inline=1 з POST — лише uploadInlineImage у tasksApi.ts; uploadTaskFiles — без inline.
  const srcAll9g = fs.readdirSync(new URL('../src/', import.meta.url), { recursive: true }).map((f) => f.replace(/\\/g, '/')).filter((f) => /\.(ts|tsx)$/.test(f));
  const inlinePost = srcAll9g.filter((f) => f !== 'tasks/tasksApi.ts' && /attachments\?inline=1/.test(noComments(read('src/' + f))));
  check(`9g: …/attachments?inline=1 — лише в tasksApi.ts (${inlinePost.join(',')})`, inlinePost.length === 0);
  check('9g tasksApi.ts: uploadInlineImage — requestForm на /attachments?inline=1, client_key і один files',
    fnOf(ta, 'uploadInlineImage').includes("/attachments?inline=1`, parts, { token, onProgress })")
    && fnOf(ta, 'uploadInlineImage').includes("[{ name: 'client_key', value: key }, { name: 'files', file:"));
  check('9g tasksApi.ts: uploadTaskFiles — без inline', !fnOf(ta, 'uploadTaskFiles').includes('inline'));
  check('9g tasksApi.ts: ?inline=1 з requestForm — рівно раз', ta.split('/attachments?inline=1`, parts').length - 1 === 1);
  // Ключ inline — окрема ціль; вставка вузла — лише після attachment.id.
  check('9g TaskDescScreen: ключ наміру — ціль inline:<taskId>', descCode.includes('intentFor(inlineIntent.current, `inline:${id}`, f.uri)'));
  check('9g TaskDescScreen: тихі повтори — withRetries', descCode.includes('await withRetries(() => session.authed((tk) => uploadInlineImage(tk, id, f, intent.key, onProgress))'));
  check('9g TaskDescScreen: вузол картинки — лише з attachment.id (після успіху)', /if \(res\.ok\) \{[\s\S]*if \(!\/\^\[0-9\]\+\$\/\.test\(attId\)\)[\s\S]*onCmd\('image', \{ attachmentId: attId, alt: null \}\)/.test(descCode)
    && descCode.split("onCmd('image'").length - 1 === 1);
  check('9g TaskDescScreen: лише чотири типи картинок', desc.includes("['image/png', 'image/jpeg', 'image/gif', 'image/webp']")
    && descCode.includes('if (!INLINE_TYPES.includes(f.mime)) { setFail(ONLY_IMAGES); return; }'));
  check('9g TaskDescScreen: вибір — pickMedia(1) / takePhoto()', descCode.includes("kind === 'media' ? pickMedia(1) : takePhoto()"));
  check('9g TaskDescScreen: показ — useMedioraImage + imageDataUrl (токен лише в нативній частині)',
    descCode.includes('useMedioraImage(workItemFileUrl(taskId, attId, true))') && descCode.includes('imageDataUrl(src, attId)'));
  check('9g TaskDescScreen: без Bearer / Authorization / рядка data: у коді', !/Bearer|Authorization|['"`]data:/.test(descCode));
  check('9g TaskDescScreen: прогрес — свій рядок', desc.includes('`Завантаження картинки… ${Math.round(upload * 100)} %`'));
  check('9g TaskDescScreen: аркуш — «Вибрати з галереї» / «Зняти фото»', desc.includes('label="Вибрати з галереї"') && desc.includes('label="Зняти фото"'));
  // Згадки — лише !external.
  const mc = descCode.split('getMentionCandidates(').length - 1;
  check('9g TaskDescScreen: getMentionCandidates — рівно раз', mc === 1);
  check('9g TaskDescScreen: mention-candidates — лише під !external', descCode.includes('if (externalRef.current || q.length < 2) return [];')
    && descCode.includes('!externalRef.current ? await session.authed((tk) => getMentionCandidates(tk, id, q)) : null'));
  check('9g TaskDescScreen: згадки й кнопка — mentions={!external}', descCode.includes('mentions={!external}') && descCode.split('mentions={!external}').length - 1 === 2);
  check('9g TaskDescScreen: затримка 250 мс і старий q — геть', desc.includes('MENTION_DELAY_MS = 250') && descCode.includes('if (my !== mentionRun.current) return [];'));
  check('9g TaskDescScreen: кандидати — mergeMentions до 8', descCode.includes('mergeMentions([], data, q, MENTION_MAX)') && desc.includes('MENTION_MAX = 8'));
  // fileShare: нова функція — кеш застосунку, прибрати підтеку, без заголовків з себе.
  check('9g fileShare.ts: imageDataUrl — через download і прибирання підтеки', fsh.includes('export async function imageDataUrl(')
    && fsh.includes('const file = await download(src,') && fsh.includes('if (dir?.exists) dir.delete();'));
}

// MM-9h (Л13, коміт А): редактор опису в деві — react-native-web, заголовок, запасний текст; DescEditor без змін.
{
  const pkg = JSON.parse(read('package.json')) as { dependencies: Record<string, string>; overrides: Record<string, string> };
  check('9h package.json: react-native-web рівно 0.21.4', pkg.dependencies['react-native-web'] === '0.21.4');
  const tip = Object.entries(pkg.dependencies).filter(([k]) => k.startsWith('@tiptap/'));
  check(`9h package.json: @tiptap/* — 3.28.0 (${tip.length})`, tip.length === 10 && tip.every(([, v]) => v === '3.28.0'));
  const ov = Object.entries(pkg.overrides ?? {});
  check(`9h package.json: overrides — лише @tiptap/* 3.28.0 (${ov.length})`, ov.length === 34 && ov.every(([k, v]) => k.startsWith('@tiptap/') && v === '3.28.0'));
  const lay = route['_layout.tsx'];
  const dBlock = lay.slice(lay.indexOf('name="task-desc/[id]"'), lay.indexOf('/>', lay.indexOf('name="task-desc/[id]"')));
  check("9h _layout: task-desc — headerTitleAlign: 'center'", dBlock.includes("headerTitleAlign: 'center'"));
  check("9h _layout: headerTitleAlign — лише в task-desc", lay.split('headerTitleAlign').length - 1 === 1);
  const desc = src['TaskDescScreen.tsx'] ?? '';
  check('9h TaskDescScreen: «Редактор не завантажився.» і «Спробувати ще»', desc.includes('>Редактор не завантажився.<')
    && desc.includes('<Button label="Спробувати ще" onPress={retryEditor} />'));
  check('9h TaskDescScreen: таймер onReady 10 с', desc.includes('const READY_MS = 10000;') && desc.includes('}, READY_MS);')
    && desc.includes('if (readyRef.current || !alive.current) return;'));
  check('9h TaskDescScreen: onReady — таймер геть', /const onReady = useCallback\(async \(\) => \{\s*readyRef\.current = true;\s*if \(readyTimer\.current\) clearTimeout\(readyTimer\.current\);/.test(desc));
  check('9h TaskDescScreen: «Спробувати ще» — введене з cur.current, новий key', desc.includes('doc: cur.current ?? o.doc, epoch: o.epoch + 1')
    && desc.includes('<DescEditor key={opened.epoch}'));
  check('9h TaskDescScreen: кнопки заголовка — відступ space.sm', desc.includes('paddingHorizontal: space.sm'));
  check('9h TaskDescScreen: console.log — лише [desc] під __DEV__', desc.split('console.').length - 1 === desc.split(DEV_DESC).length - 1
    && desc.split(DEV_DESC).length - 1 === 1);
  const ed = read('src/richEditor/DescEditor.tsx');
  check('9h DescEditor: як і раніше use dom першим рядком', ed.startsWith("'use dom';"));
  check('9h DescEditor: як і раніше без react-native / Bearer / console.log', !/from 'react-native|Bearer|console\.log/.test(ed));
}

// MM-9h (Л13, коміт Б): себе можна обрати в людях завдання; месенджер — без змін.
{
  const pp = src['PeoplePicker.tsx'];
  check('9h PeoplePicker: includeMe (типово false) і excludedNote (типово «уже в групі»)',
    pp.includes("includeMe = false, excludedNote = 'уже в групі'") && pp.includes('includeMe?: boolean;') && pp.includes('excludedNote?: string;'));
  check('9h PeoplePicker: рядок «я» — з сесії, підпис «це ти»', pp.includes("isMe ? 'це ти'")
    && pp.includes('{ user_id: Number(state.user.id), name: state.user.name, avatar_url: state.user.picture_url ?? null, is_external: isExternal(state.user) }'));
  check('9h PeoplePicker: «я» — над списком за будь-якого стану', /\{me \? \([\s\S]*?isMe \/>\s*\) : null\}\s*<View style=\{styles\.fill\}>\{list\}<\/View>/.test(pp));
  check('9h PeoplePicker: підпис виключених — excludedNote', pp.includes("const note = inGroup ? excludedNote : isMe ? 'це ти'") && pp.split("'уже в групі'").length - 1 === 1);
  check('9h PeoplePicker: у результатах себе як і раніше немає — parseUsers(raw, meId)', pp.includes('parseUsers(raw, meId)'));
  const tagOf = (s: string) => s.split('<PeoplePicker').slice(1).map((x) => x.slice(0, x.indexOf('/>')));
  const withMe = (s: string) => tagOf(s).filter((x) => /\bincludeMe\b/.test(x));
  const titled = (s: string, title: string) => tagOf(s).find((x) => x.includes(`title="${title}"`)) ?? '';
  for (const [f, ext] of [['TaskScreen.tsx', '!t.external'], ['TaskNewScreen.tsx', '!external']] as const) {
    check(`9h ${f}: includeMe — рівно 4 пікери`, withMe(src[f]).length === 4 && src[f].split('includeMe').length - 1 === 4);
    check(`9h ${f}: «Відповідальний» — includeMe без умови`, / includeMe excludedNote="уже обрано"/.test(titled(src[f], 'Відповідальний')));
    for (const t of ['Приймає', 'Співвиконавці', 'Спостерігачі']) {
      check(`9h ${f}: «${t}» — includeMe={${ext}}`, titled(src[f], t).includes(`includeMe={${ext}} excludedNote="уже обрано"`));
    }
  }
  check('9h TaskScreen: «Передати постановника» — без includeMe', titled(src['TaskScreen.tsx'], 'Передати постановника') !== ''
    && !titled(src['TaskScreen.tsx'], 'Передати постановника').includes('includeMe'));
  check('9h QuickTaskSheet: includeMe — 1', withMe(src['QuickTaskSheet.tsx']).length === 1 && src['QuickTaskSheet.tsx'].split('includeMe').length - 1 === 1);
  check('9h TaskFilters: includeMe — 1', withMe(src['TaskFilters.tsx']).length === 1 && src['TaskFilters.tsx'].split('includeMe').length - 1 === 1);
  for (const f of ['ChatsScreen.tsx', 'ChatInfoScreen.tsx', 'ForwardSheet.tsx']) {
    check(`9h ${f}: без includeMe / excludedNote`, !/includeMe|excludedNote/.test(src[f]));
  }
  for (const f of ['TaskScreen.tsx', 'TaskNewScreen.tsx', 'QuickTaskSheet.tsx', 'TaskFilters.tsx']) {
    check(`9h ${f}: у завданнях excludedNote — «уже обрано»`, withMe(src[f]).every((x) => x.includes('excludedNote="уже обрано"')));
  }
}

// MM-9h (Л13, коміт В): поля й нові елементи над клавіатурою — KeyboardScroll, useRevealOnFocus, списки з пошуком.
{
  const ks = read('src/ui/KeyboardScroll.tsx');
  const scr = read('src/ui/Screen.tsx');
  check('9h KeyboardScroll: висота клавіатури — лише useKeyboardInset (одне джерело)', ks.includes('const kb = useKeyboardInset();')
    && !/Keyboard\.addListener|KeyboardAvoidingView/.test(ks));
  check('9h KeyboardScroll: контейнер стискається на kb', ks.includes('kb > 0 ? { paddingBottom: kb } : null'));
  check('9h KeyboardScroll: прокрутка — revealTarget з margin space.lg і scrollTo', ks.includes('revealTarget({ top, height, scrollY: scrollY.current, viewH: viewH.current, margin })')
    && ks.includes('const margin = theme.space.lg;') && ks.includes('scrollTo({ y, animated: true })'));
  check('9h KeyboardScroll: вимір — measureLayout відносно getInnerViewRef, поле — currentlyFocusedInput',
    ks.includes('getInnerViewRef') && ks.includes('node.measureLayout(inner,') && ks.includes('TextInput.State.currentlyFocusedInput()'));
  check('9h KeyboardScroll: keyboardDismissMode типово не ставиться', !ks.includes('keyboardDismissMode='));
  check('9h KeyboardScroll: пропси ScrollView — наскрізь', ks.includes('{...rest}') && ks.includes('ScrollViewProps'));
  check('9h KeyboardScroll: клавіатура відкрилась / вміст виріс / onFocus — reveal', ks.includes('if (kb > 0) later();')
    && ks.includes('if (kbRef.current > 0 && TextInput.State.currentlyFocusedInput()) later();') && ks.includes('export function useRevealOnFocus('));
  check('9h KeyboardScroll: console.log лише [reveal] під __DEV__', ks.split('console.').length - 1 === 1
    && ks.includes("if (__DEV__) console.log('[reveal]', top, height, scrollY.current, viewH.current, y);"));
  check('9h Screen: scroll + keyboard — KeyboardScroll; useKeyboardInset без подвоєння', scr.includes('<KeyboardScroll')
    && scr.includes('const kbScroll = scroll && keyboard;') && scr.includes('useKeyboardInset(keyboard && !kbScroll)'));
  check('9h TaskScreen: KeyboardScroll з RefreshControl; голого <ScrollView немає', src['TaskScreen.tsx'].includes('<KeyboardScroll')
    && !src['TaskScreen.tsx'].includes('<ScrollView') && /<KeyboardScroll[\s\S]*?refreshControl=\{\s*<RefreshControl/.test(src['TaskScreen.tsx']));
  check('9h TaskNewScreen: KeyboardScroll, без useKeyboardInset і <ScrollView', src['TaskNewScreen.tsx'].includes('<KeyboardScroll')
    && !src['TaskNewScreen.tsx'].includes('useKeyboardInset') && !src['TaskNewScreen.tsx'].includes('<ScrollView'));
  // Кожен <TextInput — з onFocus; файл — з useRevealOnFocus.
  for (const f of ['TaskScreen.tsx', 'ChecklistBlock.tsx', 'TaskFilesBlock.tsx', 'TagsField.tsx', 'TaskNewScreen.tsx']) {
    const tags = src[f].split('<TextInput').slice(1).map((x) => x.slice(0, x.indexOf('/>')));
    check(`9h ${f}: кожен <TextInput — з onFocus (${tags.length})`, tags.length > 0 && tags.every((x) => /\bonFocus=/.test(x)));
    check(`9h ${f}: useRevealOnFocus`, src[f].includes('useRevealOnFocus('));
  }
  const cl = src['ChecklistBlock.tsx'];
  check('9h ChecklistBlock: Field — onFocus обовʼязковий і на TextInput', cl.includes('onBlur?: () => void; onFocus: () => void;') && cl.includes('onFocus={onFocus}'));
  check('9h ChecklistBlock: новий чек-лист — «+ Пункт» у новому списку (рівно один новий id)', cl.includes('before.current = new Set(card.checklists.map((cl) => cl.id));')
    && cl.includes('if (fresh.length === 1) setAutoAdd(fresh[0].id);') && cl.includes("autoAdd={autoAdd === cl.id}"));
  check('9h ChecklistBlock: «+ Пункт» — блок з помилкою', /<View ref=\{addBlock\}[\s\S]*?onFocus=\{revealAdd\}[\s\S]*?\{fail \?/.test(cl));
  // Списки з полем пошуку.
  for (const f of ['PeoplePicker.tsx', 'ClientSheet.tsx', 'ParentSheet.tsx', 'SpaceSheet.tsx', 'ForwardSheet.tsx', 'SearchScreen.tsx', 'SharedScreen.tsx', 'TasksScreen.tsx']) {
    check(`9h ${f}: keyboardDismissMode="on-drag" і useKeyboardInset`, src[f].includes('keyboardDismissMode="on-drag"') && src[f].includes('const kb = useKeyboardInset();'));
  }
  for (const f of ['PeoplePicker.tsx', 'ClientSheet.tsx', 'ParentSheet.tsx', 'SpaceSheet.tsx', 'ForwardSheet.tsx']) {
    check(`9h ${f}: низ контейнера = клавіатура`, src[f].includes('paddingBottom: kb > 0 ? kb : insets.bottom + theme.space.md,'));
  }
  // console.log у змінених файлах MM-9h — під __DEV__.
  const changed: Record<string, string> = { 'src/ui/KeyboardScroll.tsx': ks, 'src/ui/Screen.tsx': scr, 'src/ui/keyboardCore.ts': read('src/ui/keyboardCore.ts') };
  for (const f of ['TaskDescScreen.tsx', 'PeoplePicker.tsx', 'TaskScreen.tsx', 'TaskNewScreen.tsx', 'QuickTaskSheet.tsx', 'TaskFilters.tsx', 'ChecklistBlock.tsx',
    'TaskFilesBlock.tsx', 'TagsField.tsx', 'ClientSheet.tsx', 'ParentSheet.tsx', 'SpaceSheet.tsx', 'ForwardSheet.tsx', 'SearchScreen.tsx', 'SharedScreen.tsx', 'TasksScreen.tsx']) {
    changed['src/screens/' + f] = src[f];
  }
  changed['app/_layout.tsx'] = route['_layout.tsx'];
  for (const [f, x] of Object.entries(changed)) {
    const all = x.split('console.log(').length - 1;
    const dev = x.split('if (__DEV__) console.log(').length - 1;
    check(`9h ${f}: кожен console.log — під __DEV__ (${dev}/${all})`, all === dev);
  }
}

// MM-9h2 (Л6): рядок файла — назва файла; перейменування — ім'я без розширення (як веб).
{
  const fb = src['TaskFilesBlock.tsx'].replace(/^\s*\/\/.*$/gm, '');
  const row = fb.slice(fb.indexOf('function FileRow('), fb.indexOf('function RenameRow('));
  const rr = fb.slice(fb.indexOf('function RenameRow('), fb.indexOf('function QueueRow('));
  check('9h2 FileRow: назва — f.original_filename || \'Файл без назви\'', row.includes("const name = f.original_filename || 'Файл без назви';"));
  check('9h2 FileRow: головний рядок — {name}, ellipsizeMode="middle"', row.includes('<AppText numberOfLines={1} ellipsizeMode="middle">{name}</AppText>'));
  check('9h2 FileRow: головного рядка {k.name} немає', !/>\{k\.name\}</.test(fb));
  check('9h2 FileRow: accessibilityLabel «Файл <тип>: <назва>, <розмір>»', row.includes("accessibilityLabel={`Файл${k.name ? ` ${k.name}` : ''}: ${name}${size ? `, ${size}` : ''}`}"));
  check('9h2 saveRename: renameTaskFile( з renameStem(', fb.includes('const name = renameStem(rename.text, ext);')
    && fb.includes('renameTaskFile(tk, taskId, attId, name)') && !fb.includes('rename.text.trim()'));
  check('9h2 меню «Перейменувати»: поле — splitExt(…).base', fb.includes("setRename({ f, text: splitExt(f.original_filename ?? '').base })"));
  check('9h2 RenameRow: виділено все поле, maxLength — 255 − ext', rr.includes('{ start: 0, end: base.length }') && rr.includes('maxLength={Math.max(1, 255 - ext.length)}'));
  check('9h2 RenameRow: розширення — підписом textMuted', rr.includes('{ext ? <AppText color="textMuted">{ext}</AppText> : null}'));
  check('9h2 RenameRow: onFocus={reveal} і useRevealOnFocus(block) на місці', rr.includes('onFocus={reveal}') && rr.includes('useRevealOnFocus(block)'));
  check("9h2 screens: розбору розширення (lastIndexOf('.')) у TaskFilesBlock немає", !fb.includes("lastIndexOf('.')"));
}

console.log(`${pass} PASS / ${fail} FAIL`);
if (fail) (globalThis as unknown as { process: { exitCode: number } }).process.exitCode = 1;
