import type { FormSectionInfo, InformationFormField } from '@levante-framework/levante-zod';
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import PrimeVue from 'primevue/config';
import { describe, expect, it, vi } from 'vitest';
import FormRenderer from './FormRenderer.vue';

const FIELDS: InformationFormField[] = [
  {
    itemId: 'site_01',
    variableName: 'sampleApproach',
    kind: 'multi-select',
    required: true,
    sectionId: 'recruitment',
    questionText: 'How did you recruit?',
    options: [
      { value: 'convenience', label: 'Convenience' },
      { value: 'other', label: 'Other' },
    ],
  },
  {
    itemId: 'site_01b',
    variableName: 'sampleApproachOther',
    kind: 'text',
    required: true,
    sectionId: 'recruitment',
    questionText: 'Please specify',
    displayLogic: { field: 'sampleApproach', includes: 'other' },
  },
  {
    itemId: 'site_02',
    variableName: 'siteRecruitment',
    kind: 'text',
    required: true,
    sectionId: 'recruitment',
    questionText: 'Recruitment notes',
    infoExample:
      '<p>For example,</p><ul><li>Family-based remote assessment.</li><li>School-based data collection.</li></ul>',
  },
  {
    itemId: 'site_03',
    variableName: 'numStudents',
    kind: 'number',
    required: true,
    sectionId: 'size',
    questionText: 'How many students?',
  },
];

const SECTION_INFO: FormSectionInfo[] = [
  { sectionId: 'recruitment', title: 'Recruitment', description: '' },
  { sectionId: 'size', title: 'Size', description: '' },
];

const LANGUAGE_FIELD: InformationFormField = {
  itemId: 'site_15',
  variableName: 'siteLanguages',
  kind: 'language-selection',
  required: true,
  sectionId: 'recruitment',
  questionText: 'Spoken languages',
};

function buttonByLabel(wrapper: VueWrapper, label: string) {
  const match = wrapper.findAll('button').find((button) => button.text().includes(label));
  if (!match) throw new Error(`Button "${label}" was not found`);
  return match;
}

async function mountForm(
  saveDraft = vi.fn().mockResolvedValue(true),
  initialResponses?: Record<string, unknown>,
  extraFields: InformationFormField[] = [],
  initialPageIndex?: number,
) {
  const wrapper = mount(FormRenderer, {
    props: {
      fields: [...FIELDS, ...extraFields],
      generalPrompt: 'Please complete.',
      sectionInfo: SECTION_INFO,
      saveDraft,
      initialResponses,
      ...(initialPageIndex === undefined ? {} : { initialPageIndex }),
    },
    global: {
      plugins: [PrimeVue],
      stubs: { Dialog: true },
    },
  });
  return { wrapper, saveDraft };
}

async function startRecruitment(wrapper: VueWrapper) {
  await buttonByLabel(wrapper, 'Get started').trigger('click');
  await flushPromises();
}

async function setApproach(wrapper: VueWrapper, values: string[]) {
  await wrapper.findComponent({ name: 'MultiSelect' }).vm.$emit('update:modelValue', values);
  await flushPromises();
}

function languageSelect(wrapper: VueWrapper) {
  const select = wrapper
    .findAllComponents({ name: 'MultiSelect' })
    .find((component) => component.attributes('id') === 'site_15');
  if (!select) throw new Error('language MultiSelect was not found');
  return select;
}

async function setLanguages(wrapper: VueWrapper, codes: string[]) {
  await languageSelect(wrapper).vm.$emit('update:modelValue', codes);
  await flushPromises();
}

describe('FormRenderer', () => {
  it('pages through intro and sections with Previous and Section X of Y', async () => {
    const { wrapper, saveDraft } = await mountForm();

    expect(wrapper.text()).toContain('Please complete.');
    expect(wrapper.text()).not.toContain('Section');
    expect(saveDraft).not.toHaveBeenCalled();

    await startRecruitment(wrapper);
    expect(wrapper.text()).toContain('Recruitment');
    expect(wrapper.text()).toContain('Section 1 of 2');
    expect(saveDraft).toHaveBeenCalledTimes(1);
    expect(saveDraft).toHaveBeenCalledWith({}, { silent: true, pageIndex: 1 });

    await setApproach(wrapper, ['convenience']);
    await wrapper.get('#site_02').setValue('email');
    await buttonByLabel(wrapper, 'Next').trigger('click');
    await flushPromises();

    expect(wrapper.text()).toContain('Size');
    expect(wrapper.text()).toContain('Section 2 of 2');
    expect(buttonByLabel(wrapper, 'Submit').exists()).toBe(true);

    await buttonByLabel(wrapper, 'Previous').trigger('click');
    await flushPromises();
    expect(wrapper.text()).toContain('Recruitment');
    expect(wrapper.text()).toContain('Section 1 of 2');
  });

  it('blocks Next when a required field is empty or only whitespace', async () => {
    const { wrapper } = await mountForm();
    await startRecruitment(wrapper);

    await buttonByLabel(wrapper, 'Next').trigger('click');
    await flushPromises();
    expect(wrapper.text()).toContain('This field is required');
    expect(wrapper.text()).toContain('Section 1 of 2');

    await setApproach(wrapper, ['convenience']);
    await wrapper.get('#site_02').setValue('   ');
    await buttonByLabel(wrapper, 'Next').trigger('click');
    await flushPromises();
    expect(wrapper.text()).toContain('This field is required');
    expect(wrapper.text()).toContain('Section 1 of 2');
  });

  it('gives the language MultiSelect English options, no bh, and search', async () => {
    const { wrapper } = await mountForm(vi.fn().mockResolvedValue(true), undefined, [LANGUAGE_FIELD]);
    await startRecruitment(wrapper);

    const select = languageSelect(wrapper);
    const options = select.props('options') as Array<{ value: string; label: string }>;
    expect(options).toContainEqual({ value: 'en', label: 'English' });
    expect(options.map((option) => option.value)).not.toContain('bh');
    expect(select.props('filter')).toBe(true);
  });

  it('shows the language Other textarea only when Other is selected', async () => {
    const { wrapper } = await mountForm(vi.fn().mockResolvedValue(true), undefined, [LANGUAGE_FIELD]);
    await startRecruitment(wrapper);

    expect(wrapper.find('#site_15-other').exists()).toBe(false);

    await setLanguages(wrapper, ['other']);
    expect(wrapper.find('#site_15-other').exists()).toBe(true);
    expect(wrapper.get('#site_15-other').attributes('aria-label')).toBe('Other (Describe)');

    await setLanguages(wrapper, ['en']);
    expect(wrapper.find('#site_15-other').exists()).toBe(false);
  });

  it('blocks Next when required language-selection has no codes', async () => {
    const { wrapper, saveDraft } = await mountForm(vi.fn().mockResolvedValue(true), undefined, [LANGUAGE_FIELD]);
    await startRecruitment(wrapper);
    await setApproach(wrapper, ['convenience']);
    await wrapper.get('#site_02').setValue('email');

    await buttonByLabel(wrapper, 'Next').trigger('click');
    await flushPromises();

    expect(wrapper.text()).toContain('This field is required');
    expect(wrapper.text()).toContain('Section 1 of 2');
    expect(saveDraft).toHaveBeenCalledTimes(1);
  });

  it('blocks Save when Other is selected without a description', async () => {
    const { wrapper, saveDraft } = await mountForm(vi.fn().mockResolvedValue(true), undefined, [LANGUAGE_FIELD]);
    await startRecruitment(wrapper);
    await setApproach(wrapper, ['convenience']);
    await wrapper.get('#site_02').setValue('email');
    await setLanguages(wrapper, ['other']);

    await buttonByLabel(wrapper, 'Save').trigger('click');
    await flushPromises();

    expect(wrapper.text()).toContain('This field is required');
    expect(wrapper.get('#site_15-other').classes()).toContain('p-invalid');
    expect(saveDraft).toHaveBeenCalledTimes(1);
  });

  it('blocks Save when Other description is only whitespace', async () => {
    const { wrapper, saveDraft } = await mountForm(vi.fn().mockResolvedValue(true), undefined, [LANGUAGE_FIELD]);
    await startRecruitment(wrapper);
    await setApproach(wrapper, ['convenience']);
    await wrapper.get('#site_02').setValue('email');
    await setLanguages(wrapper, ['other']);
    await wrapper.get('#site_15-other').setValue('   ');

    await buttonByLabel(wrapper, 'Save').trigger('click');
    await flushPromises();

    expect(wrapper.text()).toContain('This field is required');
    expect(wrapper.get('#site_15-other').classes()).toContain('p-invalid');
    expect(saveDraft).toHaveBeenCalledTimes(1);
  });

  it('allows Next when a language is selected', async () => {
    const { wrapper, saveDraft } = await mountForm(vi.fn().mockResolvedValue(true), undefined, [LANGUAGE_FIELD]);
    await startRecruitment(wrapper);
    await setApproach(wrapper, ['convenience']);
    await wrapper.get('#site_02').setValue('email');
    await setLanguages(wrapper, ['en']);

    await buttonByLabel(wrapper, 'Next').trigger('click');
    await flushPromises();

    expect(wrapper.text()).toContain('Section 2 of 2');
    expect(saveDraft).toHaveBeenCalled();
  });

  it('saves selected languages and a trimmed Other description', async () => {
    const { wrapper, saveDraft } = await mountForm(vi.fn().mockResolvedValue(true), undefined, [LANGUAGE_FIELD]);
    await startRecruitment(wrapper);
    await setApproach(wrapper, ['convenience']);
    await wrapper.get('#site_02').setValue('email');
    await setLanguages(wrapper, ['en']);
    await buttonByLabel(wrapper, 'Save').trigger('click');
    await flushPromises();

    expect(saveDraft.mock.calls.at(-1)?.[0]).toEqual({
      sampleApproach: ['convenience'],
      sampleApproachOther: null,
      siteRecruitment: 'email',
      siteLanguages: { codes: ['en'], otherDescription: null },
    });

    await setLanguages(wrapper, ['en', 'other']);
    await wrapper.get('#site_15-other').setValue('  Quechua  ');
    await buttonByLabel(wrapper, 'Save').trigger('click');
    await flushPromises();

    expect(saveDraft.mock.calls.at(-1)?.[0]).toEqual({
      sampleApproach: ['convenience'],
      sampleApproachOther: null,
      siteRecruitment: 'email',
      siteLanguages: { codes: ['en', 'other'], otherDescription: 'Quechua' },
    });
  });

  it('keeps ISO codes when optional Other has no description', async () => {
    const optionalLanguage: InformationFormField = { ...LANGUAGE_FIELD, required: false };
    const { wrapper, saveDraft } = await mountForm(vi.fn().mockResolvedValue(true), undefined, [optionalLanguage]);
    await startRecruitment(wrapper);
    await setApproach(wrapper, ['convenience']);
    await wrapper.get('#site_02').setValue('email');
    await setLanguages(wrapper, ['en', 'other']);
    await buttonByLabel(wrapper, 'Save').trigger('click');
    await flushPromises();

    expect(saveDraft.mock.calls.at(-1)?.[0]).toEqual({
      sampleApproach: ['convenience'],
      sampleApproachOther: null,
      siteRecruitment: 'email',
      siteLanguages: { codes: ['en'], otherDescription: null },
    });
  });

  it('sends null when optional Other has no description and no ISO codes', async () => {
    const optionalLanguage: InformationFormField = { ...LANGUAGE_FIELD, required: false };
    const { wrapper, saveDraft } = await mountForm(vi.fn().mockResolvedValue(true), undefined, [optionalLanguage]);
    await startRecruitment(wrapper);
    await setApproach(wrapper, ['convenience']);
    await wrapper.get('#site_02').setValue('email');
    await setLanguages(wrapper, ['other']);
    await buttonByLabel(wrapper, 'Save').trigger('click');
    await flushPromises();

    expect(saveDraft.mock.calls.at(-1)?.[0]).toEqual({
      sampleApproach: ['convenience'],
      sampleApproachOther: null,
      siteRecruitment: 'email',
      siteLanguages: null,
    });
  });

  it('sends null when an optional language selection is cleared', async () => {
    const optionalLanguage: InformationFormField = { ...LANGUAGE_FIELD, required: false };
    const { wrapper, saveDraft } = await mountForm(vi.fn().mockResolvedValue(true), undefined, [optionalLanguage]);
    await startRecruitment(wrapper);
    await setApproach(wrapper, ['convenience']);
    await wrapper.get('#site_02').setValue('email');
    await setLanguages(wrapper, ['en']);
    await buttonByLabel(wrapper, 'Save').trigger('click');
    await flushPromises();

    await setLanguages(wrapper, []);
    await buttonByLabel(wrapper, 'Save').trigger('click');
    await flushPromises();

    expect(saveDraft.mock.calls.at(-1)?.[0]).toEqual({
      sampleApproach: ['convenience'],
      sampleApproachOther: null,
      siteRecruitment: 'email',
      siteLanguages: null,
    });
  });

  it('renders the language field when the saved selection is null', async () => {
    const optionalLanguage: InformationFormField = { ...LANGUAGE_FIELD, required: false };
    const { wrapper, saveDraft } = await mountForm(
      vi.fn().mockResolvedValue(true),
      {
        sampleApproach: ['convenience'],
        siteRecruitment: 'email',
        siteLanguages: null,
      },
      [optionalLanguage],
    );
    await startRecruitment(wrapper);

    expect(languageSelect(wrapper).props('modelValue')).toEqual([]);
    expect(wrapper.find('#site_15-other').exists()).toBe(false);

    await setLanguages(wrapper, ['en']);
    await buttonByLabel(wrapper, 'Save').trigger('click');
    await flushPromises();

    expect(saveDraft.mock.calls.at(-1)?.[0].siteLanguages).toEqual({
      codes: ['en'],
      otherDescription: null,
    });
  });

  it('renders the language field when the saved value is leftover text', async () => {
    const { wrapper } = await mountForm(
      vi.fn().mockResolvedValue(true),
      {
        sampleApproach: ['convenience'],
        siteRecruitment: 'email',
        siteLanguages: 'Spanish and English',
      },
      [LANGUAGE_FIELD],
    );
    await startRecruitment(wrapper);

    expect(wrapper.text()).toContain('Spoken languages');
    expect(languageSelect(wrapper).props('modelValue')).toEqual([]);
    expect(wrapper.find('#site_15-other').exists()).toBe(false);
  });

  it('drops Other description when Other is removed', async () => {
    const { wrapper, saveDraft } = await mountForm(vi.fn().mockResolvedValue(true), undefined, [LANGUAGE_FIELD]);
    await startRecruitment(wrapper);
    await setApproach(wrapper, ['convenience']);
    await wrapper.get('#site_02').setValue('email');
    await setLanguages(wrapper, ['en', 'other']);
    await wrapper.get('#site_15-other').setValue('Quechua');
    await setLanguages(wrapper, ['en']);
    await buttonByLabel(wrapper, 'Save').trigger('click');
    await flushPromises();

    expect(saveDraft.mock.calls.at(-1)?.[0]).toEqual({
      sampleApproach: ['convenience'],
      sampleApproachOther: null,
      siteRecruitment: 'email',
      siteLanguages: { codes: ['en'], otherDescription: null },
    });
  });

  it('shows Other text only when Other is selected', async () => {
    const { wrapper } = await mountForm();
    await startRecruitment(wrapper);

    expect(wrapper.text()).not.toContain('Please specify');

    await setApproach(wrapper, ['other']);
    expect(wrapper.text()).toContain('Please specify');

    await setApproach(wrapper, ['convenience']);
    expect(wrapper.text()).not.toContain('Please specify');
  });

  it('keeps digits only and clears the numbers-only error on blur', async () => {
    const { wrapper } = await mountForm();
    await startRecruitment(wrapper);
    await setApproach(wrapper, ['convenience']);
    await wrapper.get('#site_02').setValue('email');
    await buttonByLabel(wrapper, 'Next').trigger('click');
    await flushPromises();

    const input = wrapper.get('#site_03');
    await input.setValue('12a3');
    await flushPromises();
    expect(wrapper.text()).toContain('Numbers only');
    expect((input.element as HTMLInputElement).value).toBe('123');

    await input.trigger('blur');
    await flushPromises();
    expect(wrapper.text()).not.toContain('Numbers only');
  });

  it('disables Previous while a save is in progress', async () => {
    const { wrapper } = await mountForm();
    await startRecruitment(wrapper);
    await setApproach(wrapper, ['convenience']);
    await wrapper.get('#site_02').setValue('email');
    await buttonByLabel(wrapper, 'Next').trigger('click');
    await flushPromises();

    await wrapper.setProps({ isSaving: true });
    await flushPromises();

    expect(buttonByLabel(wrapper, 'Previous').attributes('disabled')).toBeDefined();
  });

  it('does not advance after Next if the user went back during save', async () => {
    let finishSave: (ok: boolean) => void = () => {};
    const saveDraft = vi
      .fn()
      .mockResolvedValueOnce(true)
      .mockImplementationOnce(
        () =>
          new Promise<boolean>((resolve) => {
            finishSave = resolve;
          }),
      )
      .mockResolvedValue(true);
    const { wrapper } = await mountForm(saveDraft);
    await startRecruitment(wrapper);
    await setApproach(wrapper, ['convenience']);
    await wrapper.get('#site_02').setValue('email');

    const nextClick = buttonByLabel(wrapper, 'Next').trigger('click');
    await flushPromises();

    await buttonByLabel(wrapper, 'Previous').trigger('click');
    await flushPromises();
    expect(wrapper.text()).toContain('Please complete.');

    finishSave(true);
    await nextClick;
    await flushPromises();

    expect(wrapper.text()).toContain('Please complete.');
    expect(wrapper.text()).not.toContain('Section 2 of 2');
  });

  it('does not submit from a non-last page', async () => {
    const { wrapper } = await mountForm();
    await startRecruitment(wrapper);
    await setApproach(wrapper, ['convenience']);
    await wrapper.get('#site_02').setValue('email');

    await wrapper.get('form').trigger('submit');
    await flushPromises();

    expect(wrapper.emitted('submit')).toBeUndefined();
    expect(wrapper.text()).toContain('Section 1 of 2');
  });

  it('advances Next only after a successful draft save', async () => {
    const saveDraft = vi.fn().mockResolvedValueOnce(true).mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    const { wrapper } = await mountForm(saveDraft);
    await startRecruitment(wrapper);
    await setApproach(wrapper, ['convenience']);
    await wrapper.get('#site_02').setValue('email');

    await buttonByLabel(wrapper, 'Next').trigger('click');
    await flushPromises();
    expect(wrapper.text()).toContain('Section 1 of 2');

    await buttonByLabel(wrapper, 'Next').trigger('click');
    await flushPromises();
    expect(wrapper.text()).toContain('Section 2 of 2');
    expect(saveDraft).toHaveBeenCalledTimes(3);
  });

  it('sends null for Other text after displayLogic hides it', async () => {
    const { wrapper, saveDraft } = await mountForm();
    await startRecruitment(wrapper);

    await setApproach(wrapper, ['other']);
    await wrapper.get('#site_01b').setValue('word of mouth');
    await wrapper.get('#site_02').setValue('email');
    await buttonByLabel(wrapper, 'Save').trigger('click');
    await flushPromises();

    await setApproach(wrapper, ['convenience']);
    await buttonByLabel(wrapper, 'Save').trigger('click');
    await flushPromises();

    expect(saveDraft.mock.calls.at(-1)?.[0]).toEqual({
      sampleApproach: ['convenience'],
      sampleApproachOther: null,
      siteRecruitment: 'email',
    });
  });

  it('sends null when a saved optional answer is cleared', async () => {
    const optionalNotes: InformationFormField = {
      itemId: 'site_02b',
      variableName: 'siteNotes',
      kind: 'text',
      required: false,
      sectionId: 'recruitment',
      questionText: 'Optional notes',
    };
    const { wrapper, saveDraft } = await mountForm(
      undefined,
      {
        sampleApproach: ['convenience'],
        siteRecruitment: 'email',
        siteNotes: 'old note',
      },
      [optionalNotes],
    );
    await startRecruitment(wrapper);

    await wrapper.get('#site_02b').setValue('');
    await buttonByLabel(wrapper, 'Save').trigger('click');
    await flushPromises();

    expect(saveDraft.mock.calls.at(-1)?.[0]).toEqual({
      sampleApproach: ['convenience'],
      sampleApproachOther: null,
      siteRecruitment: 'email',
      siteNotes: null,
    });
  });

  it('renders example HTML lists as stored instead of rewriting them to paragraphs', async () => {
    const wrapper = mount(FormRenderer, {
      props: {
        fields: FIELDS,
        generalPrompt: 'Please complete.',
        sectionInfo: SECTION_INFO,
        saveDraft: vi.fn().mockResolvedValue(true),
      },
      global: {
        plugins: [PrimeVue],
        stubs: {
          Dialog: {
            template: '<div><slot name="header" /><slot /></div>',
          },
        },
      },
    });
    await startRecruitment(wrapper);

    await wrapper.get('.survey-form__example-trigger').trigger('click');
    await flushPromises();

    const example = wrapper.get('.survey-form__example-panel');
    expect(example.html()).toContain('<ul>');
    expect(example.html()).toContain('<li>');
    expect(example.html()).not.toMatch(/<p>Family-based remote assessment\.<\/p>/);
  });

  it('fills saved answers and shows Other text when Other was saved', async () => {
    const { wrapper } = await mountForm(undefined, {
      sampleApproach: ['other'],
      sampleApproachOther: 'word of mouth',
      siteRecruitment: 'email',
    });
    await startRecruitment(wrapper);

    expect(wrapper.findComponent({ name: 'MultiSelect' }).props('modelValue')).toEqual(['other']);
    expect(wrapper.text()).toContain('Please specify');
    expect((wrapper.get('#site_01b').element as HTMLTextAreaElement).value).toBe('word of mouth');
    expect((wrapper.get('#site_02').element as HTMLTextAreaElement).value).toBe('email');
  });

  it('hides Other text when the saved approach is not Other', async () => {
    const { wrapper, saveDraft } = await mountForm(undefined, {
      sampleApproach: ['convenience'],
      sampleApproachOther: 'word of mouth',
      siteRecruitment: 'email',
    });
    await startRecruitment(wrapper);

    expect(wrapper.text()).not.toContain('Please specify');

    await buttonByLabel(wrapper, 'Save').trigger('click');
    await flushPromises();

    expect(saveDraft.mock.calls.at(-1)?.[0]).toEqual({
      sampleApproach: ['convenience'],
      sampleApproachOther: null,
      siteRecruitment: 'email',
    });
  });

  it('advances Next when required fields were saved', async () => {
    const { wrapper } = await mountForm(undefined, {
      sampleApproach: ['convenience'],
      siteRecruitment: 'email',
    });
    await startRecruitment(wrapper);
    await buttonByLabel(wrapper, 'Next').trigger('click');
    await flushPromises();

    expect(wrapper.text()).toContain('Size');
    expect(wrapper.text()).toContain('Section 2 of 2');
    expect(wrapper.text()).not.toContain('This field is required');
  });

  it('opens on the saved page and clamps a page past the end', async () => {
    const { wrapper: saved } = await mountForm(vi.fn().mockResolvedValue(true), undefined, [], 1);
    expect(saved.text()).toContain('Section 1 of 2');
    expect(saved.text()).not.toContain('Please complete.');

    const { wrapper: pastTheEnd } = await mountForm(vi.fn().mockResolvedValue(true), undefined, [], 9);
    expect(pastTheEnd.text()).toContain('Section 2 of 2');
    expect(buttonByLabel(pastTheEnd, 'Submit').exists()).toBe(true);
  });

  it('does not submit a reopened last page while an earlier required answer is empty', async () => {
    for (const initialPageIndex of [2, 9]) {
      const { wrapper } = await mountForm(vi.fn().mockResolvedValue(true), undefined, [], initialPageIndex);
      expect(wrapper.text()).toContain('Section 2 of 2');
      expect(buttonByLabel(wrapper, 'Submit').attributes('type')).toBe('submit');

      await wrapper.get('form').trigger('submit');
      await flushPromises();

      expect(wrapper.emitted('submit')).toBeUndefined();
      expect(wrapper.text()).toContain('Section 1 of 2');
      expect(wrapper.text()).toContain('How did you recruit?');
      expect(wrapper.text()).toContain('This field is required');
      expect(wrapper.text()).not.toContain('How many students?');
    }
  });

  it('returns to the earlier page when its visible required answer is empty or whitespace', async () => {
    const { wrapper: missingOther } = await mountForm(
      vi.fn().mockResolvedValue(true),
      {
        sampleApproach: ['other'],
        siteRecruitment: 'email',
        numStudents: 12,
      },
      [],
      2,
    );
    await missingOther.get('form').trigger('submit');
    await flushPromises();

    expect(missingOther.emitted('submit')).toBeUndefined();
    expect(missingOther.text()).toContain('Section 1 of 2');
    expect(missingOther.text()).toContain('Please specify');
    expect(missingOther.get('#site_01b').classes()).toContain('p-invalid');

    const { wrapper: whitespace } = await mountForm(
      vi.fn().mockResolvedValue(true),
      {
        sampleApproach: ['convenience'],
        siteRecruitment: '   ',
        numStudents: 12,
      },
      [],
      2,
    );
    await whitespace.get('form').trigger('submit');
    await flushPromises();

    expect(whitespace.emitted('submit')).toBeUndefined();
    expect(whitespace.text()).toContain('Section 1 of 2');
    expect(whitespace.get('#site_02').classes()).toContain('p-invalid');
  });

  it('stays on the last page when only that required answer is empty', async () => {
    const saveDraft = vi.fn().mockResolvedValue(true);
    const { wrapper } = await mountForm(
      saveDraft,
      {
        sampleApproach: ['convenience'],
        siteRecruitment: 'email',
      },
      [],
      2,
    );
    await wrapper.get('form').trigger('submit');
    await flushPromises();

    expect(wrapper.emitted('submit')).toBeUndefined();
    expect(saveDraft).not.toHaveBeenCalled();
    expect(wrapper.text()).toContain('Section 2 of 2');
    expect(wrapper.text()).toContain('How many students?');
    expect(wrapper.text()).toContain('This field is required');
  });

  it('saves the page being left when Submit jumps to an earlier gap', async () => {
    const saveDraft = vi.fn().mockResolvedValue(true);
    const { wrapper: edited } = await mountForm(saveDraft, undefined, [], 2);

    await edited.getComponent({ name: 'InputText' }).vm.$emit('update:modelValue', '40');
    await edited.get('form').trigger('submit');
    await flushPromises();

    expect(edited.emitted('submit')).toBeUndefined();
    expect(edited.text()).toContain('Section 1 of 2');
    expect(edited.text()).toContain('This field is required');
    expect(saveDraft).toHaveBeenCalledWith({ numStudents: 40 }, { silent: true, pageIndex: 1 });

    const { wrapper: cleared } = await mountForm(
      saveDraft,
      {
        numStudents: 12,
      },
      [],
      2,
    );
    await cleared.getComponent({ name: 'InputText' }).vm.$emit('update:modelValue', '');
    await cleared.get('form').trigger('submit');
    await flushPromises();

    expect(cleared.emitted('submit')).toBeUndefined();
    expect(cleared.text()).toContain('Section 1 of 2');
    expect(saveDraft).toHaveBeenLastCalledWith({ numStudents: null }, { silent: true, pageIndex: 1 });
  });

  it('stays on the last page when the jump save fails', async () => {
    const saveDraft = vi.fn().mockResolvedValue(false);
    const { wrapper } = await mountForm(
      saveDraft,
      {
        numStudents: 12,
      },
      [],
      2,
    );
    await wrapper.get('form').trigger('submit');
    await flushPromises();

    expect(wrapper.emitted('submit')).toBeUndefined();
    expect(wrapper.text()).toContain('Section 2 of 2');
    expect(wrapper.text()).not.toContain('How did you recruit?');
    expect(saveDraft).toHaveBeenCalledWith({ numStudents: 12 }, { silent: true, pageIndex: 1 });
  });

  it('does not jump after Submit if the user left the page during save', async () => {
    let finishSave: (ok: boolean) => void = () => {};
    const saveDraft = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise<boolean>((resolve) => {
            finishSave = resolve;
          }),
      )
      .mockResolvedValue(true);
    const { wrapper } = await mountForm(saveDraft, { numStudents: 12 }, [], 2);

    const submit = wrapper.get('form').trigger('submit');
    await flushPromises();

    await buttonByLabel(wrapper, 'Previous').trigger('click');
    await flushPromises();
    await buttonByLabel(wrapper, 'Previous').trigger('click');
    await flushPromises();
    expect(wrapper.text()).toContain('Please complete.');

    finishSave(true);
    await submit;
    await flushPromises();

    expect(wrapper.emitted('submit')).toBeUndefined();
    expect(wrapper.text()).toContain('Please complete.');
    expect(wrapper.text()).not.toContain('How did you recruit?');
    expect(wrapper.text()).not.toContain('This field is required');
  });

  it('submits every field when earlier required answers are filled', async () => {
    const { wrapper } = await mountForm(
      vi.fn().mockResolvedValue(true),
      {
        sampleApproach: ['convenience'],
        sampleApproachOther: 'word of mouth',
        siteRecruitment: 'email',
        numStudents: 12,
      },
      [],
      9,
    );
    await wrapper.get('form').trigger('submit');
    await flushPromises();

    expect(wrapper.emitted('submit')?.[0]).toEqual([
      {
        sampleApproach: ['convenience'],
        sampleApproachOther: null,
        siteRecruitment: 'email',
        numStudents: 12,
      },
    ]);
  });

  it('saves the page Next lands on, including the intro', async () => {
    const { wrapper, saveDraft } = await mountForm();
    await startRecruitment(wrapper);
    expect(saveDraft).toHaveBeenCalledWith({}, { silent: true, pageIndex: 1 });

    await setApproach(wrapper, ['convenience']);
    await wrapper.get('#site_02').setValue('email');
    await buttonByLabel(wrapper, 'Next').trigger('click');
    await flushPromises();

    expect(saveDraft.mock.calls.at(-1)).toEqual([
      {
        sampleApproach: ['convenience'],
        sampleApproachOther: null,
        siteRecruitment: 'email',
      },
      { silent: true, pageIndex: 2 },
    ]);
  });

  it('saves the current page from Save', async () => {
    const { wrapper, saveDraft } = await mountForm(vi.fn().mockResolvedValue(true), undefined, [], 1);
    await setApproach(wrapper, ['convenience']);
    await wrapper.get('#site_02').setValue('email');
    await buttonByLabel(wrapper, 'Save').trigger('click');
    await flushPromises();

    expect(saveDraft.mock.calls.at(-1)).toEqual([
      {
        sampleApproach: ['convenience'],
        sampleApproachOther: null,
        siteRecruitment: 'email',
      },
      { pageIndex: 1 },
    ]);
  });

  it('saves the page being left when Previous moves back', async () => {
    const { wrapper, saveDraft } = await mountForm();
    await startRecruitment(wrapper);
    await buttonByLabel(wrapper, 'Previous').trigger('click');
    await flushPromises();

    expect(wrapper.text()).toContain('Please complete.');
    expect(saveDraft.mock.calls.at(-1)).toEqual([
      {
        sampleApproach: null,
        sampleApproachOther: null,
        siteRecruitment: null,
      },
      { silent: true, pageIndex: 0 },
    ]);
  });

  it('saves cleared answers and hidden displayLogic fields when Previous moves back', async () => {
    const { wrapper, saveDraft } = await mountForm(
      vi.fn().mockResolvedValue(true),
      {
        sampleApproach: ['other'],
        sampleApproachOther: 'word of mouth',
        siteRecruitment: 'email',
        numStudents: 12,
      },
      [],
      2,
    );

    await wrapper.getComponent({ name: 'InputText' }).vm.$emit('update:modelValue', '');
    await buttonByLabel(wrapper, 'Previous').trigger('click');
    await flushPromises();

    expect(wrapper.text()).toContain('Section 1 of 2');
    expect(saveDraft.mock.calls.at(-1)).toEqual([{ numStudents: null }, { silent: true, pageIndex: 1 }]);

    await setApproach(wrapper, ['convenience']);
    await wrapper.get('#site_02').setValue('');
    await buttonByLabel(wrapper, 'Previous').trigger('click');
    await flushPromises();

    expect(wrapper.text()).toContain('Please complete.');
    expect(saveDraft.mock.calls.at(-1)).toEqual([
      {
        sampleApproach: ['convenience'],
        sampleApproachOther: null,
        siteRecruitment: null,
      },
      { silent: true, pageIndex: 0 },
    ]);
  });

  it('stays on the current page when Previous save fails', async () => {
    const saveDraft = vi.fn().mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    const { wrapper } = await mountForm(saveDraft);
    await startRecruitment(wrapper);
    await buttonByLabel(wrapper, 'Previous').trigger('click');
    await flushPromises();

    expect(wrapper.text()).toContain('Section 1 of 2');
    expect(wrapper.text()).not.toContain('Please complete.');
    expect(saveDraft).toHaveBeenLastCalledWith(
      {
        sampleApproach: null,
        sampleApproachOther: null,
        siteRecruitment: null,
      },
      { silent: true, pageIndex: 0 },
    );
  });

  it('stays on the intro when its save fails', async () => {
    const { wrapper, saveDraft } = await mountForm(vi.fn().mockResolvedValue(false));
    await startRecruitment(wrapper);

    expect(wrapper.text()).toContain('Please complete.');
    expect(saveDraft).toHaveBeenCalledWith({}, { silent: true, pageIndex: 1 });
  });
});
