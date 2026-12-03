import Icon from "./Icon.jsx";

export function ErrorMessage({ message, onRetry }) {
  if (!message) return null;
  return (
    <div className="alert alert-error" role="alert">
      <Icon name="alertCircle" className="alert-icon" />
      <span>{message}</span>
      {onRetry && <button className="text-button" onClick={onRetry}>Réessayer</button>}
    </div>
  );
}

export function ToastMessage({ message }) {
  if (!message) return null;
  return (
    <div className="toast-message" role="status">
      <Icon name="checkCircle" className="toast-icon" />
      <span>{message}</span>
    </div>
  );
}

export function EmptyState({ title, description }) {
  return (
    <div className="empty-state">
      <strong>{title}</strong>
      <p>{description}</p>
    </div>
  );
}

export function LoadingRows({ count = 4 }) {
  return (
    <div className="loading-rows" aria-label="Chargement" role="status">
      {Array.from({ length: count }, (_, index) => <span key={index} />)}
    </div>
  );
}
