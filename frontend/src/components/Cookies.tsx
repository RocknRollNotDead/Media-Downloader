import { useEffect, useState } from 'react';
import { Button, FileButton, Group, Text } from '@mantine/core';
import { api } from '../globals';
import { t } from '../i18n';

const headers = { 'X-Requested-With': 'ui' };

export default function Cookies() {
  const [present, setPresent] = useState(false);
  const [error, setError] = useState('');

  const call = async (init?: RequestInit) => {
    setError('');
    try {
      const response = await fetch(api + '/cookies', init);
      if (!response.ok) throw new Error();
      setPresent((await response.json()).present);
    } catch {
      setError(t.cookiesBad);
    }
  };

  useEffect(() => { call(); }, []);

  const upload = (file: File | null) => {
    if (!file) return;
    const body = new FormData();
    body.append('file', file);
    call({ method: 'POST', headers, body });
  };

  return (
    <Group gap="xs">
      <Text size="sm">Cookies: {present ? t.cookiesOn : t.cookiesOff}</Text>
      <FileButton onChange={upload} accept=".txt">
        {(props) => <Button {...props} size="compact-sm" variant="default">{t.upload}</Button>}
      </FileButton>
      {present && <Button size="compact-sm" variant="subtle" onClick={() => call({ method: 'DELETE', headers })}>{t.remove}</Button>}
      {error && <Text size="sm" c="red">{error}</Text>}
    </Group>
  );
}
