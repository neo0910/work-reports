import { Dialog } from "../../../shared/ui/Dialog";
import { useActivityDetails, type ActivityDialogProps } from "../logic/useActivityDetails";
import styles from "./ActivityDialog.module.css";

export function ActivityDialog(props: ActivityDialogProps) {
  const { hasActivity, summary, tools, areas, edited, commands, prompts } = useActivityDetails(props);

  return (
    <Dialog
      open={props.open}
      onOpenChange={props.onOpenChange}
      title={`Activity · ${props.label}`}
      description="Automatically collected activity summary for this day and key."
      size="lg"
    >
      {!hasActivity ? (
        <p className={styles.empty}>No activity recorded for this cell.</p>
      ) : (
        <div className={styles.root}>
          <dl className={styles.summary}>
            {summary.map((item) => (
              <div key={item.label} className={styles.stat}>
                <dt className={styles.statLabel}>{item.label}</dt>
                <dd className={styles.statValue}>{item.value}</dd>
              </div>
            ))}
          </dl>

          {tools.length > 0 && (
            <section className={styles.section}>
              <h3 className={styles.heading}>Tools</h3>
              <p className={styles.text}>{tools.join(" · ")}</p>
            </section>
          )}

          {areas.length > 0 && (
            <section className={styles.section}>
              <h3 className={styles.heading}>Areas</h3>
              <ul className={styles.list}>
                {areas.map((area) => (
                  <li key={area.name}>
                    {area.name} <span className={styles.muted}>· {area.edits} edits</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {edited.length > 0 && (
            <section className={styles.section}>
              <h3 className={styles.heading}>Most edited files</h3>
              <ul className={styles.list}>
                {edited.map((file) => (
                  <li key={file.file} className={styles.mono}>
                    {file.file} <span className={styles.muted}>· {file.count}×</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {commands.length > 0 && (
            <section className={styles.section}>
              <h3 className={styles.heading}>Commands</h3>
              <ul className={styles.list}>
                {commands.map((command) => (
                  <li key={command} className={styles.mono}>
                    {command}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {prompts.length > 0 && (
            <section className={styles.section}>
              <h3 className={styles.heading}>Prompts</h3>
              <ul className={styles.list}>
                {prompts.map((prompt, index) => (
                  <li key={`${index}-${prompt.slice(0, 24)}`}>{prompt}</li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
    </Dialog>
  );
}
