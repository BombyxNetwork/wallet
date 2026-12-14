export function MnemonicGrid({ mnemonic }: { mnemonic: string }) {
  return (
    <div className="words" data-testid="pp-vault-mnemonic">
      {mnemonic
        .split(" ")
        .filter(Boolean)
        .map((word, i) => (
          <div key={i}>
            <span>{i + 1}. </span>
            {word}
          </div>
        ))}
    </div>
  );
}
