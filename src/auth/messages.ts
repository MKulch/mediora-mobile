// MM-2 (Л6): тексти помилок входу — на «ти»; message сервера має перевагу (правило 403).
// Чиста функція без react-native; тест — tests/session.test.ts.
import type { Failure } from './session';

export function loginErrorText(f: Failure): string {
  if (f.message) return f.message;
  switch (f.code) {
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
