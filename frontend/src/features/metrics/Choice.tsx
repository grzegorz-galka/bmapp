import own from './CreateMetricDialog.module.css';

/** One radio button of a choice, named by its label and described by its hint. */
export function Choice({
  id,
  group,
  label,
  description,
  checked,
  onChange,
}: {
  id: string;
  group: string;
  label: string;
  description?: string;
  checked: boolean;
  onChange: () => void;
}) {
  return (
    <div className={own.choice}>
      <input
        id={id}
        type="radio"
        name={group}
        checked={checked}
        aria-describedby={description ? `${id}-hint` : undefined}
        onChange={onChange}
      />
      <span>
        <label htmlFor={id}>{label}</label>
        {description && (
          <span id={`${id}-hint`} className={own.choiceHint}>
            {description}
          </span>
        )}
      </span>
    </div>
  );
}
