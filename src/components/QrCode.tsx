import React, { useMemo, useState } from 'react';
import { View } from 'react-native';
import { native } from '../platform/native';
import { householdFromCode, qrMatrix } from '../utils/qr';
import { useLanguage } from '../utils/i18n';
import { Banner, Button, Sheet, Text } from './ui';

export function QrCode({ text, size = 120 }: { text: string; size?: number }) {
  const rows = useMemo(() => qrMatrix(text), [text]);
  const cell = Math.floor(size / (rows.length + 8));
  return (
    <View style={{ padding: cell * 4, backgroundColor: '#FFFFFF', alignSelf: 'flex-start' }} accessible accessibilityLabel="QR">
      {rows.map((row, r) => (
        <View key={r} style={{ flexDirection: 'row' }}>
          {row.map((on, c) => <View key={c} style={{ width: cell, height: cell, backgroundColor: on ? '#000000' : '#FFFFFF' }} />)}
        </View>
      ))}
    </View>
  );
}

const camera = native.camera();
/** Phones only. In a browser, type the code printed under the square. */
export const canScanCards = !!camera;

export function CardScanner({ onClose, onFound }: { onClose: () => void; onFound: (householdId: string) => boolean }) {
  return camera ? <Scanner lib={camera} onClose={onClose} onFound={onFound} /> : null;
}

function Scanner({ lib, onClose, onFound }: { lib: NonNullable<typeof camera>; onClose: () => void; onFound: (id: string) => boolean }) {
  const { tr } = useLanguage();
  const [permission, ask] = lib.useCameraPermissions();
  const [unknown, setUnknown] = useState(false);
  return (
    <Sheet visible onClose={onClose} title={tr('Scan family card', 'കുടുംബ കാർഡ് സ്കാൻ ചെയ്യുക')}>
      {unknown && <Banner tone="danger">{tr('That card does not belong to a household in your ward.', 'ഈ കാർഡ് നിങ്ങളുടെ വാർഡിലെ കുടുംബത്തിന്റേതല്ല.')}</Banner>}
      {permission?.granted ? (
        <lib.CameraView
          style={{ height: 320, borderRadius: 10, overflow: 'hidden' }}
          barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
          onBarcodeScanned={({ data }) => {
            const id = householdFromCode(data);
            if (!id || !onFound(id)) setUnknown(true);
          }}
        />
      ) : (
        <>
          <Text style={{ marginBottom: 12 }}>{tr('The camera is used only to read the card.', 'കാർഡ് വായിക്കാൻ മാത്രമാണ് ക്യാമറ.')}</Text>
          <Button label={tr('Allow camera', 'ക്യാമറ അനുവദിക്കുക')} onPress={() => { ask(); }} />
        </>
      )}
    </Sheet>
  );
}
