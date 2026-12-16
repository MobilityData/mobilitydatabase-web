import { ThemeProvider } from '@mui/material';
import { fireEvent, render, screen } from '@testing-library/react';
import { theme } from '../../../../Theme';
import { AllowedValues } from './AllowedValues';

const planIds = Array.from({ length: 55 }, (_, i) => `${i + 1}-1`);

const renderValues = (
  props: Parameters<typeof AllowedValues>[0],
): ReturnType<typeof render> =>
  render(
    <ThemeProvider theme={theme}>
      <AllowedValues {...props} />
    </ThemeProvider>,
  );

describe('AllowedValues', () => {
  it('shows a short list whole, suggestion first', () => {
    renderValues({
      allowed: { values: ['creditcard', 'key'], source: null },
      found: 'KEY',
      suggestion: '"key"',
    });
    const chips = screen.getAllByText(/^(key|creditcard)$/);
    expect(chips.map((c) => c.textContent)).toEqual(['key', 'creditcard']);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('shows the closest of a long list until expanded', () => {
    renderValues({
      allowed: {
        values: planIds,
        source: { file: 'system_pricing_plans.json', key: 'plan_id' },
      },
      found: '1-2',
    });
    expect(screen.getByText(/system_pricing_plans\.json/)).toBeTruthy();
    expect(screen.getAllByText(/^\d+-1$/)).toHaveLength(3);
    fireEvent.click(screen.getByRole('button', { name: 'Show all 55' }));
    expect(screen.getAllByText(/^\d+-1$/)).toHaveLength(55);
  });

  it('explains an empty list from another file', () => {
    renderValues({
      allowed: {
        values: [],
        source: { file: 'system_regions.json', key: 'region_id' },
      },
      found: 'north',
    });
    expect(
      screen.getByText(
        /system_regions\.json is missing from the feed or lists none/,
      ),
    ).toBeTruthy();
  });
});
