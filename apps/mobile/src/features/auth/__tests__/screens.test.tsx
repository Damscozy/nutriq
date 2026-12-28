/* eslint-disable import/first -- modules are imported after jest.mock so the mocks apply */
import { act, fireEvent, screen } from '@testing-library/react-native';

import { ApiError } from '@/core/domain/errors';
import { renderWithProviders } from '@/test-utils/render';

const mockParams: Record<string, string> = {};
jest.mock('expo-router', () => {
  const { Text } = jest.requireActual('react-native');
  return {
    router: { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: () => true },
    Link: ({ children }: { children: React.ReactNode }) => <Text>{children}</Text>,
    Stack: { Screen: () => null },
    useLocalSearchParams: () => mockParams,
  };
});
jest.mock('@/services/api/endpoints', () => ({
  authApi: {
    config: jest.fn(async () => ({
      password_policy: { min_length: 10, require_letter: true, require_number: true, require_upper: false, require_symbol: false, max_length_bytes: 72 },
      google_enabled: false,
      terms_version: 'v1',
      privacy_version: 'v1',
      email_verification: true,
    })),
    login: jest.fn(),
    register: jest.fn(),
    resetPassword: jest.fn(async () => undefined),
  },
  accountApi: { me: jest.fn() },
}));

import { authApi } from '@/services/api/endpoints';
import { ResetPasswordScreen } from '../presentation/screens/ResetPasswordScreen';
import { SignInScreen } from '../presentation/screens/SignInScreen';
import { SignUpScreen } from '../presentation/screens/SignUpScreen';

beforeEach(() => jest.clearAllMocks());

describe('sign in', () => {
  it('shows field errors instead of calling the server when empty', async () => {
    await renderWithProviders(<SignInScreen />);
    await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Sign in' })));
    expect(await screen.findByText('Enter your email address')).toBeOnTheScreen();
    expect(screen.getByText('Enter your password')).toBeOnTheScreen();
    expect(authApi.login).not.toHaveBeenCalled();
  });

  it('toggles password visibility', async () => {
    await renderWithProviders(<SignInScreen />);
    const input = screen.getByLabelText('Password');
    expect(input.props.secureTextEntry).toBe(true);
    await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Show password' })));
    expect(screen.getByLabelText('Password').props.secureTextEntry).toBe(false);
    await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Hide password' })));
    expect(screen.getByLabelText('Password').props.secureTextEntry).toBe(true);
  });

  it('shows the server message for wrong credentials without saying whether the email exists', async () => {
    (authApi.login as jest.Mock).mockRejectedValueOnce(new ApiError({ code: 'INVALID_CREDENTIALS', status: 401 }));
    await renderWithProviders(<SignInScreen />);
    await act(async () => fireEvent.changeText(screen.getByLabelText('Email'), 'ada@example.com'));
    await act(async () => fireEvent.changeText(screen.getByLabelText('Password'), 'wrongpass1'));
    await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Sign in' })));
    expect(await screen.findByText(/email and password combination didn’t work/)).toBeOnTheScreen();
  });

  it('leaves Google sign-in out when it is not set up', async () => {
    await renderWithProviders(<SignInScreen />);
    expect(screen.queryByRole('button', { name: 'Continue with Google' })).toBeNull();
  });

  it('shows a network failure as a friendly message', async () => {
    (authApi.login as jest.Mock).mockRejectedValueOnce(new ApiError({ code: 'NETWORK_ERROR', status: 0 }));
    await renderWithProviders(<SignInScreen />);
    await act(async () => fireEvent.changeText(screen.getByLabelText('Email'), 'ada@example.com'));
    await act(async () => fireEvent.changeText(screen.getByLabelText('Password'), 'password1'));
    await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Sign in' })));
    expect(await screen.findByText(/couldn’t reach NutriQ/)).toBeOnTheScreen();
  });
});

describe('create account', () => {
  const press = (name: string) => act(async () => fireEvent.press(screen.getByRole('button', { name })));
  const fillStepOne = async () => {
    await act(async () => fireEvent.changeText(screen.getByLabelText('Full name'), 'Ada Obi'));
    await act(async () => fireEvent.changeText(screen.getByLabelText('Email'), 'ada@example.com'));
    await press('Continue');
  };

  it('checks the name and email before asking for a password, and keeps them on the way back', async () => {
    await renderWithProviders(<SignUpScreen />);
    await press('Continue');
    expect(await screen.findByText('Enter your full name')).toBeOnTheScreen();
    expect(screen.queryByLabelText('Password')).toBeNull();
    await fillStepOne();
    expect(await screen.findByLabelText('Password')).toBeOnTheScreen();
    await press('Back');
    expect(screen.getByLabelText('Email').props.value).toBe('ada@example.com');
  });

  it('uses the server password policy and requires terms and matching passwords', async () => {
    await renderWithProviders(<SignUpScreen />);
    await fillStepOne();
    expect(await screen.findByText('○ At least 10 characters')).toBeOnTheScreen();
    await act(async () => fireEvent.changeText(screen.getByLabelText('Password'), 'password12'));
    expect(screen.getByText('✓ At least 10 characters')).toBeOnTheScreen();
    await act(async () => fireEvent.changeText(screen.getByLabelText('Confirm password'), 'password13'));
    await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Create account' })));
    expect(await screen.findByText('Passwords do not match')).toBeOnTheScreen();
    expect(screen.getByText('Accept the terms and privacy policy to continue')).toBeOnTheScreen();
    expect(authApi.register).not.toHaveBeenCalled();
  });

  it('goes back to the email field when the email is already registered', async () => {
    (authApi.register as jest.Mock).mockRejectedValueOnce(new ApiError({ code: 'EMAIL_TAKEN', status: 409 }));
    await renderWithProviders(<SignUpScreen />);
    await fillStepOne();
    await screen.findByText('○ At least 10 characters');
    await act(async () => fireEvent.changeText(screen.getByLabelText('Password'), 'password12'));
    await act(async () => fireEvent.changeText(screen.getByLabelText('Confirm password'), 'password12'));
    await act(async () => fireEvent.press(screen.getByRole('checkbox', { name: /Terms of Service/ })));
    await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Create account' })));
    expect(await screen.findByText(/already exists/)).toBeOnTheScreen();
    expect(screen.getByLabelText('Email')).toBeOnTheScreen();
    expect(authApi.register).toHaveBeenCalledWith({
      full_name: 'Ada Obi',
      email: 'ada@example.com',
      password: 'password12',
      confirm_password: 'password12',
      accept_terms: true,
    });
  });
});

describe('reset password', () => {
  it('uses the token from the emailed link', async () => {
    mockParams.token = 'tok_abcdefghijklmnopqrstuvwxyz0123456789';
    await renderWithProviders(<ResetPasswordScreen />);
    await screen.findByText('○ At least 10 characters');
    expect(screen.queryByLabelText('Reset link')).toBeNull();
    await act(async () => fireEvent.changeText(screen.getByLabelText('New password'), 'password12'));
    await act(async () => fireEvent.changeText(screen.getByLabelText('Confirm new password'), 'password12'));
    await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Set new password' })));
    expect(await screen.findByRole('header', { name: 'Password updated' })).toBeOnTheScreen();
    expect(authApi.resetPassword).toHaveBeenCalledWith({ token: mockParams.token, new_password: 'password12', confirm_password: 'password12' });
    delete mockParams.token;
  });
});
