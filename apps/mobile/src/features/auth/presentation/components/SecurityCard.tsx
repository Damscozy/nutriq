
import { Chip } from '@/components/ui/Chip';
import { ListRow, ListSection } from '@/components/ui/List';
import { Wrap } from '@/components/ui/Wrap';

import { useSecurityViewModel } from '../viewmodels/useSecurityViewModel';

/** Profile > Security: biometric sign-in, app lock and password. */
export function SecurityCard() {
  const { state, actions } = useSecurityViewModel();
  if (!state.signedIn) return null;
  const { label, biometricOn, appLock } = state;
  return (
    <ListSection title="Security">
      <ListRow
        icon="lock"
        field="lilac"
        title={`Sign in with ${label ?? 'biometrics'}`}
        subtitle={label ? 'After you sign out, come back without your password.' : 'Set up a fingerprint or face in your phone settings first.'}
        disabled={!label && !biometricOn}
        toggle={{ value: biometricOn, onChange: actions.setBiometric }}
      />
      {biometricOn ? (
        <ListRow
          icon="phone"
          field="peach"
          title="Lock the app"
          subtitle="Ask again when you come back to NutriQ."
          toggle={{ value: appLock, onChange: actions.setAppLock }}>
          {appLock ? (
            <Wrap>
              {state.lockDelays.map((d) => (
                <Chip key={d.seconds} label={d.label} selected={state.lockAfterSeconds === d.seconds} onPress={() => actions.setLockDelay(d.seconds)} />
              ))}
            </Wrap>
          ) : null}
        </ListRow>
      ) : null}
      {state.hasPassword ? <ListRow icon="pencil" field="sky" title="Change password" onPress={actions.changePassword} /> : null}
    </ListSection>
  );
}
