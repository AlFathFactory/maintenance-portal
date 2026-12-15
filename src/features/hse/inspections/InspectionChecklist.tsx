import { useTranslation } from 'react-i18next';
import type { Checklist, InspectionResultValue } from '../../../domain/hse';
import type { AnswerMap, CommentMap } from './inspectionModel';
import { resultLabel } from './inspectionPresentation';

const choices: InspectionResultValue[] = ['OK', 'Faulty', 'N/A'];

export function InspectionChecklist({
  checklist,
  answers,
  comments,
  editable,
  disabled = false,
  onAnswer,
  onComment,
}: {
  checklist: Checklist;
  answers: AnswerMap;
  comments: CommentMap;
  editable: boolean;
  disabled?: boolean;
  onAnswer?(itemId: string, result: InspectionResultValue): void;
  onComment?(sectionId: string, value: string): void;
}) {
  const { t, i18n } = useTranslation();
  return (
    <div className="inspection-sections">
      {checklist.sections.map((section, sectionIndex) => {
        const name = i18n.language === 'ar' ? section.name_ar : section.name_en;
        const completed = section.items.filter((item) => Boolean(answers[item.id])).length;
        return (
          <section
            className="inspection-section"
            key={section.id}
            aria-labelledby={`inspection-section-${section.id}`}
          >
            <div className="inspection-section-heading">
              <span>{sectionIndex + 1}</span>
              <div>
                <h2 id={`inspection-section-${section.id}`}>{name}</h2>
                <small>
                  <bdi dir="ltr">
                    {completed} / {section.items.length}
                  </bdi>{' '}
                  {t('inspectionUI.completed')}
                </small>
              </div>
            </div>
            <div className="inspection-section-items">
              {section.items.map((item, itemIndex) => (
                <fieldset
                  key={item.id}
                  disabled={disabled}
                  id={`inspection-item-${item.id}`}
                  className={`inspection-checkpoint ${answers[item.id] === 'Faulty' ? 'inspection-checkpoint-faulty' : ''}`}
                >
                  <legend>
                    <span>
                      {sectionIndex + 1}.{itemIndex + 1}
                    </span>{' '}
                    <span lang="en" dir="ltr">
                      {item.check_text_en}
                    </span>
                  </legend>
                  {editable ? (
                    <div className="inspection-result-options">
                      {choices.map((choice) => (
                        <label
                          key={choice}
                          className={answers[item.id] === choice ? 'selected' : ''}
                        >
                          <input
                            type="radio"
                            name={`result-${item.id}`}
                            value={choice}
                            checked={answers[item.id] === choice}
                            onChange={() => onAnswer?.(item.id, choice)}
                          />
                          {resultLabel(choice, t)}
                        </label>
                      ))}
                    </div>
                  ) : (
                    <span
                      className={`inspection-result inspection-result-${answers[item.id]?.replace('/', '') ?? 'unanswered'}`}
                    >
                      {resultLabel(answers[item.id], t)}
                    </span>
                  )}
                </fieldset>
              ))}
              {section.items.length === 0 && <p>{t('checklistUI.emptySection')}</p>}
            </div>
            <div className="inspection-comment">
              {editable ? (
                <label htmlFor={`comment-${section.id}`}>{t('inspectionUI.comments')}</label>
              ) : (
                <strong>{t('inspectionUI.comments')}</strong>
              )}
              {editable ? (
                <textarea
                  id={`comment-${section.id}`}
                  rows={3}
                  disabled={disabled}
                  dir="auto"
                  value={comments[section.id] ?? ''}
                  onChange={(event) => onComment?.(section.id, event.target.value)}
                />
              ) : (
                <p id={`comment-${section.id}`} dir="auto">
                  {comments[section.id] || t('inspectionUI.noComments')}
                </p>
              )}
            </div>
          </section>
        );
      })}
    </div>
  );
}
