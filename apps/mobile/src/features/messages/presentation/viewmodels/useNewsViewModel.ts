import { useMessagePreferences, useSetMessagePreferences } from '../queries';

export function useNewsViewModel() {
  const saved = useMessagePreferences();
  const set = useSetMessagePreferences();
  const now = set.isPending ? set.variables : saved.data;
  const push = now?.news_push ?? false;
  const email = now?.news_email ?? false;
  return {
    state: {
      push,
      email,
      disabled: !saved.data || set.isPending,
      /** Nobody has answered yet, so Home asks. */
      asking: saved.data?.asked === false,
      saving: set.isPending,
      failed: set.isError,
    },
    actions: {
      setPush: (v: boolean) => set.mutate({ news_push: v, news_email: email }),
      setEmail: (v: boolean) => set.mutate({ news_push: push, news_email: v }),
      answer: (yes: boolean) => set.mutate({ news_push: yes, news_email: yes }),
    },
  };
}
