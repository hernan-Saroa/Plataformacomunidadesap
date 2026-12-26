import { memo } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { captionHeight } from './qrGuides';

const captionLines = ['Escanee el código QR', 'para verificar el', 'certificado'];
export const qrCaption = captionLines.join(' ');

// La vista en vivo y el posicionador nunca contienen el enlace de un certificado emitido.
export const QrSample = memo(function QrSample({ size }: { size: number }) {
  return (
    <span className="ad-qr-sample" aria-hidden="true" style={{ gridTemplateRows: `${size}fr ${captionHeight}fr` }}>
      <QRCodeSVG value="BORRADOR SIN VALIDEZ" level="M" marginSize={4} />
      <svg viewBox={`0 0 ${size} ${captionHeight}`}>
        <text
          fill="#0066cc"
          fontFamily="Arial, sans-serif"
          fontWeight="normal"
          textRendering="geometricPrecision"
          fontSize={Math.min(8, (size - 4) / 10)}
          textAnchor="middle"
        >
          {captionLines.map((line, i) => (
            <tspan key={line} x={size / 2} y={10 + i * 11}>
              {line}
            </tspan>
          ))}
        </text>
      </svg>
    </span>
  );
});
