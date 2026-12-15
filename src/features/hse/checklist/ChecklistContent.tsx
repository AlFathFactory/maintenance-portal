import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  checklistText,
  type ChecklistDisplaySection,
  type ChecklistMoveDirection,
} from './checklistModel';

interface Props<Section extends ChecklistDisplaySection> {
  sections: Section[];
  editable?: boolean;
  actionsDisabled?: boolean;
  ordering?: {
    disabled: boolean;
    itemGapIds: readonly string[];
    onMoveSection(section: Section, direction: ChecklistMoveDirection): void;
    onMoveItem(
      section: Section,
      item: Section['items'][number],
      direction: ChecklistMoveDirection,
    ): void;
    onNormalizeItems(section: Section): void;
  };
  onAddItem?(section: Section): void;
  onEditSection?(section: Section): void;
  onDeleteSection?(section: Section): void;
  onEditItem?(item: Section['items'][number]): void;
  onDeleteItem?(item: Section['items'][number]): void;
}

export function ChecklistContent<Section extends ChecklistDisplaySection>({
  sections,
  editable = false,
  actionsDisabled = false,
  ordering,
  onAddItem,
  onEditSection,
  onDeleteSection,
  onEditItem,
  onDeleteItem,
}: Props<Section>) {
  return (
    <div className="checklist-sections" aria-busy={actionsDisabled || undefined}>
      {sections.map((section, index) => (
        <SectionView
          key={section.id}
          section={section}
          number={index + 1}
          sectionCount={sections.length}
          editable={editable}
          actionsDisabled={actionsDisabled}
          ordering={ordering}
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
  sectionCount,
  editable,
  actionsDisabled,
  ordering,
  onAddItem,
  onEditSection,
  onDeleteSection,
  onEditItem,
  onDeleteItem,
}: Omit<Props<Section>, 'sections'> & { section: Section; number: number; sectionCount: number }) {
  const { t, i18n } = useTranslation();
  const [expanded, setExpanded] = useState(true);
  const name = checklistText(section.name_en, section.name_ar, i18n.language);
  const description = checklistText(section.description_en, section.description_ar, i18n.language);
  const contentId = `checklist-section-${section.id}`;
  return (
    <section className="checklist-section" aria-labelledby={`checklist-heading-${section.id}`}>
      <div className="checklist-section-header">
        <div className="checklist-section-main">
          <button
            type="button"
            className="checklist-toggle"
            aria-expanded={expanded}
            aria-controls={contentId}
            aria-label={t(expanded ? 'checklistUI.collapse' : 'checklistUI.expand', { name })}
            onClick={() => setExpanded(!expanded)}
          >
            {expanded ? '−' : '+'}
          </button>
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
              {ordering && (
                <>
                  <OrderButtons
                    up={`${t('checklistOrder.sectionUp')}: ${name}`}
                    down={`${t('checklistOrder.sectionDown')}: ${name}`}
                    first={number === 1}
                    last={number === sectionCount}
                    disabled={ordering.disabled}
                    onMove={(direction) => ordering.onMoveSection(section, direction)}
                  />
                  {ordering.itemGapIds.includes(section.id) && (
                    <button
                      type="button"
                      disabled={ordering.disabled}
                      onClick={() => ordering.onNormalizeItems(section)}
                    >
                      {t('checklistOrder.normalizeItems')}
                    </button>
                  )}
                </>
              )}
              <button
                type="button"
                className="checklist-add-item"
                disabled={actionsDisabled}
                onClick={() => onAddItem?.(section)}
              >
                {t('checklistUI.addCheckpoint')}
              </button>
              <button
                type="button"
                disabled={actionsDisabled}
                onClick={() => onEditSection?.(section)}
              >
                {t('checklistUI.editSection')}
              </button>
              <button
                type="button"
                className="checklist-danger-text"
                disabled={actionsDisabled}
                onClick={() => onDeleteSection?.(section)}
              >
                {t('checklistUI.deleteSection')}
              </button>
            </>
          )}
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
                    {ordering && (
                      <OrderButtons
                        up={`${t('checklistOrder.itemUp')}: ${checklistText(item.check_text_en, item.check_text_ar, i18n.language)}`}
                        down={`${t('checklistOrder.itemDown')}: ${checklistText(item.check_text_en, item.check_text_ar, i18n.language)}`}
                        first={index === 0}
                        last={index === section.items.length - 1}
                        disabled={ordering.disabled}
                        onMove={(direction) => ordering.onMoveItem(section, item, direction)}
                      />
                    )}
                    <button
                      type="button"
                      disabled={actionsDisabled}
                      onClick={() => onEditItem?.(item)}
                      aria-label={`${t('checklistUI.editCheckpoint')}: ${checklistText(item.check_text_en, item.check_text_ar, i18n.language)}`}
                    >
                      {t('checklistEditor.edit')}
                    </button>
                    <button
                      type="button"
                      className="checklist-danger-text"
                      disabled={actionsDisabled}
                      onClick={() => onDeleteItem?.(item)}
                      aria-label={`${t('checklistUI.deleteCheckpoint')}: ${checklistText(item.check_text_en, item.check_text_ar, i18n.language)}`}
                    >
                      {t('checklistEditor.delete')}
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

function OrderButtons({
  up,
  down,
  first,
  last,
  disabled,
  onMove,
}: {
  up: string;
  down: string;
  first: boolean;
  last: boolean;
  disabled: boolean;
  onMove(direction: ChecklistMoveDirection): void;
}) {
  return (
    <span className="checklist-order-controls">
      {([-1, 1] as const).map((direction) => (
        <button
          key={direction}
          type="button"
          title={direction === -1 ? up : down}
          aria-label={direction === -1 ? up : down}
          disabled={disabled || (direction === -1 ? first : last)}
          onClick={() => onMove(direction)}
        >
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d={direction === -1 ? 'm6 15 6-6 6 6' : 'm6 9 6 6 6-6'} />
          </svg>
        </button>
      ))}
    </span>
  );
}
