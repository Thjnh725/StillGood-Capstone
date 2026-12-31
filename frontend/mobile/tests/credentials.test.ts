import { loginSchema, registerSchema } from '../src/features/auth/schemas/authSchemas';

const fixture = { username: '  nguyenvana  ', fullName: 'Test User', email: 'test@example.com', phoneNumber: '0912345678', password: 'abc12345', confirmPassword: 'abc12345' };
describe('credential normalization', () => {
  it('normalizes username for login and registration without case folding', () => {
    expect(loginSchema.parse({ username: ' NguyenVanA ', password: fixture.password }).username).toBe('NguyenVanA');
    expect(registerSchema.parse(fixture).username).toBe('nguyenvana');
  });
  it.each(['nguyen van a', 'nguyen\tvan', 'nguyen\u00a0van'])('rejects internal whitespace: %s', (username) => {
    const result = registerSchema.safeParse({ ...fixture, username });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0]?.message).toBe('Tên tài khoản không được chứa khoảng trắng.');
  });
  it.each(['abc12345', 'abc12345 ', ' abc12345', 'abc 12345', '        '])('preserves exact password: %s', (password) => {
    expect(loginSchema.parse({ username: fixture.username, password }).password).toBe(password);
    expect(registerSchema.parse({ ...fixture, password, confirmPassword: password }).password).toBe(password);
  });
  it('rejects confirmation differing only by whitespace', () => {
    expect(registerSchema.safeParse({ ...fixture, confirmPassword: 'abc12345 ' }).success).toBe(false);
  });
});
