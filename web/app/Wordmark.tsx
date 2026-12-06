// The Wax wordmark: lowercase "wax" with a mint dot. Styled by .wordmark and
// .wordmark-dot (globals.css and brand.css).
export default function Wordmark() {
  return (
    <span className="wordmark" role="img" aria-label="Wax" translate="no">
      <span aria-hidden="true">wax</span>
      <span className="wordmark-dot" aria-hidden="true" />
    </span>
  );
}
