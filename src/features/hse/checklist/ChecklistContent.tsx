import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { checklistText, type ChecklistDisplaySection } from './checklistModel';

interface Props<Section extends ChecklistDisplaySection> {
  sections: Section[];
  editable?: boolean;
  onAddItem?(section: Section): void;
  onEditSection?(section: Section): void;
  onDeleteSection?(section: Section): void;
  onEditItem?(item: Section['items'][number]): void;
  onDeleteItem?(item: Section['items'][number]): void;
}

export function ChecklistContent<Section extends ChecklistDisplaySection>({
  sections,
  editable = false,
  onAddItem,
  onEditSection,
  onDeleteSection,
  onEditItem,
  onDeleteItem,
}: Props<Section>) {
  return (
    <div className="checklist-sections">
      {sections.map((section, index) => (
        <SectionView
          key={section.id}
          section={section}
          number={index + 1}
          editable={editable}
          onAddItem={onAddItem}
          onEditSection={onEditSection}
          onDeleteSection={onDeleteSection}
          onEditItem={onEditItem}
          onDeleteItem={onDeleteItem}
        />
      ))}
    </div>
  );
}

function SectionView<Section extends ChecklistDisplaySection>({
  section,
  number,
  editable,
  onAddItem,
  onEditSection,
  onDeleteSection,
  onEditItem,
  onDeleteItem,
}: Omit<Props<Section>, 'sections'> & { section: Section; number: number }) {
  const { t, i18n } = useTranslation();
  const [expanded, setExpanded] = useState(true);
  const name = checklistText(section.name_en, section.name_ar, i18n.language);
  const description = checklistText(section.description_en, section.description_ar, i18n.language);
  const contentId = `checklist-section-${section.id}`;
  return (
    <section className="checklist-section" aria-labelledby={`checklist-heading-${section.id}`}>
      <div className="checklist-section-header">
        <div className="checklist-section-main">
          <span className="checklist-section-number">{number}</span>
          <div>
            <h2 id={`checklist-heading-${section.id}`} dir="auto">
              {name}
            </h2>
            {description && (
              <p className="checklist-content-description" dir="auto">
                {description}
              </p>
            )}
            <small>{t('checklistUI.itemCount', { count: section.items.length })}</small>
          </div>
        </div>
        <div className="checklist-actions">
          {editable && (
            <>
              <button type="button" onClick={() => onAddItem?.(section)}>
                {t('checklistUI.addCheckpoint')}
              </button>
              <button type="button" onClick={() => onEditSection?.(section)}>
                {t('checklistUI.editSection')}
              </button>
              <button
                type="button"
                className="checklist-danger-text"
                onClick={() => onDeleteSection?.(section)}
              >
                {t('checklistUI.deleteSection')}
              </button>
            </>
          )}
          <button
            type="button"
            aria-expanded={expanded}
            aria-controls={contentId}
            aria-label={t(expanded ? 'checklistUI.collapse' : 'checklistUI.expand', { name })}
            onClick={() => setExpanded(!expanded)}
          >
            {expanded ? '−' : '+'}
          </button>
        </div>
      </div>
      <div id={contentId} className="checklist-section-body" hidden={!expanded}>
        {section.items.length === 0 ? (
          <p className="checklist-empty-item">{t('checklistUI.emptySection')}</p>
        ) : (
          <ol className="checklist-items">
            {section.items.map((item, index) => (
              <li key={item.id}>
                <span className="checklist-item-number">
                  {number}.{index + 1}
                </span>
                <span className="checklist-item-text" dir="auto">
                  {checklistText(item.check_text_en, item.check_text_ar, i18n.language)}
                  {(item.description_en || item.description_ar) && (
                    <small className="checklist-content-description" dir="auto">
                      {checklistText(item.description_en, item.description_ar, i18n.language)}
                    </small>
                  )}
                </span>
                {editable && (
                  <span className="checklist-item-actions">
                    <button
                      type="button"
                      onClick={() => onEditItem?.(item)}
                      aria-label={`${t('checklistUI.editCheckpoint')}: ${checklistText(item.check_text_en, item.check_text_ar, i18n.language)}`}
                    >
                      {t('checklistUI.editCheckpoint')}
                    </button>
                    <button
                      type="button"
                      className="checklist-danger-text"
                      onClick={() => onDeleteItem?.(item)}
                      aria-label={`${t('checklistUI.deleteCheckpoint')}: ${checklistText(item.check_text_en, item.check_text_ar, i18n.language)}`}
                    >
                      {t('checklistUI.deleteCheckpoint')}
                    </button>
                  </span>
                )}
              </li>
            ))}
          </ol>
        )}
      </div>
    </section>
  );
}
