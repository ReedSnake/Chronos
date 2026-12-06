import { BlobMascot } from './BlobMascot';

export function RabbitPlayground({ mood, caret }) {
  return (
    <div className="rabbit-playground">
      <BlobMascot mood={mood} caret={caret} />
    </div>
  );
}
