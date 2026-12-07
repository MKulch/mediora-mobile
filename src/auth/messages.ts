// MM-2 (Л6): тексти помилок входу — на «ти»; message сервера має перевагу (правило 403).
// Чиста функція без react-native; тест — tests/session.test.ts.
import type { Failure } from './session';

// MM-4 (Л6): коди входу Google — сервера (§5.8) і застосунку (googleResult.ts).
export function loginErrorText(f: Failure): string {
  if (f.message) return f.message;
  if (f.code === 'google_no_token' || f.code.startsWith('google_sdk')) {
    return `Не вдалося увійти через Google (${f.code}). Спробуй ще раз.`;
  }
  switch (f.code) {
    case 'invalid_token':
      return 'Не вдалося перевірити вхід Google — спробуй ще раз.';
    case 'email_not_verified':
      return 'Пошта акаунта Google не підтверджена.';
    case 'google_not_linked':
      return 'Цей акаунт Google не привʼязаний до Медіори. Увійди через сайт Медіори або обери інший акаунт Google.';
    case 'google_app_disabled':
      return 'Вхід через Google з телефона зараз вимкнено. Спробуй пізніше.';
    case 'google_play_services':
      return 'Для входу через Google потрібні сервіси Google Play. Онови їх і спробуй ще.';
    case 'google_unavailable':
      return 'Вхід через Google працює лише у збірці застосунку, не в Expo Go.';
    case 'invalid_credentials':
      return 'Неправильна пошта або пароль.';
    case 'account_disabled':
      return 'Обліковий запис вимкнено. Звернись до адміністратора.';
    case 'app_external_closed':
      return 'Застосунок поки відкритий лише для співробітників.';
    case 'too_many_attempts': {
      const min = Math.max(1, Math.ceil((f.retryAfter ?? 0) / 60));
      return `Забагато спроб. Спробуй через ${min} хв.`;
    }
    case 'network':
    case 'no_server':
      return 'Немає зв\'язку з Медіорою. Перевір інтернет і спробуй ще.';
    case 'mixed_auth':
    case 'bad_origin':
    case 'bad_app_version':
      return `Помилка застосунку (${f.code}). Напиши адміністратору.`;
    default:
      return `Не вдалося увійти (${f.code}).`;
  }
}
