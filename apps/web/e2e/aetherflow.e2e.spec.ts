import { expect, Page, test } from '@playwright/test';

async function waitForBootRadialWipe(page: Page): Promise<void> {
  const pctBadge = page.locator('div.fixed.inset-0.z-50 span.font-mono-tabular', {
    hasText: /%$/,
  });
  await expect(pctBadge).toHaveCount(0, { timeout: 5_000 });
  await expect(page.getByText('Welcome, Commander')).toBeVisible();
}

test.describe('AETHERFLOW E2E — Shell, Tri-Modal, CFD Studio & CAB Moderation', () => {
  test('01. Boot Radial Wipe completes and reveals Command Overview', async ({ page }) => {
    await page.goto('/');

    // RadialRevealOverlay inicia com contador percentual coral e revela a interface após ~720ms
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'oceanic-glass');
    await waitForBootRadialWipe(page);

    await expect(page.getByRole('heading', { name: /Optimize Quarter PUE/i })).toBeVisible();
    await expect(
      page.getByRole('grid', { name: 'Grade Interativa 2D CFD Digital Twin' })
    ).toBeVisible();
  });

  test('02. Tri-Modal theme switching (Skeuo / V29 Coral / Oceanic) updates data-theme and radial origin', async ({
    page,
  }) => {
    await page.goto('/');
    await waitForBootRadialWipe(page);

    const switcher = page.getByRole('radiogroup', { name: 'Modo Visual Tri-Modal' });
    const html = page.locator('html');

    await expect(html).toHaveAttribute('data-theme', 'oceanic-glass');

    // Alternar para Skeuomorphism Atelier
    await switcher.getByRole('button', { name: /Skeuo/i }).click();
    await expect(html).toHaveAttribute('data-theme', 'skeuo-atelier');
    const vtOriginAfterSkeuo = await html.evaluate((el) => ({
      x: el.style.getPropertyValue('--vt-x'),
      y: el.style.getPropertyValue('--vt-y'),
    }));
    expect(vtOriginAfterSkeuo.x).toMatch(/px$/);
    expect(vtOriginAfterSkeuo.y).toMatch(/px$/);

    // Alternar para V29 Executive Coral
    await switcher.getByRole('button', { name: /V29 Coral/i }).click();
    await expect(html).toHaveAttribute('data-theme', 'v29-pearl');

    // Alternar de volta para Oceanic Glass
    await switcher.getByRole('button', { name: /Oceanic/i }).click();
    await expect(html).toHaveAttribute('data-theme', 'oceanic-glass');
  });

  test('03. LumenCurvedSidebar collapses and expands cleanly across viewports', async ({
    page,
  }) => {
    await page.goto('/');
    await waitForBootRadialWipe(page);

    const sidebar = page.locator('aside[aria-label="Navegação Principal AETHERFLOW"]');
    await expect(sidebar).toBeVisible();
    await expect(sidebar.getByText('AETHERFLOW')).toBeVisible();
    await expect(sidebar.getByText('Andriy M.')).toBeVisible();

    const expandedBox = await sidebar.boundingBox();
    expect(expandedBox?.width).toBeGreaterThanOrEqual(240);

    // Colapsar Sidebar
    await sidebar.getByRole('button', { name: /Collapse Sidebar/i }).click();
    await expect(sidebar.getByRole('button', { name: /Expand Sidebar/i })).toBeVisible();
    await expect(sidebar.getByText('Andriy M.')).toBeHidden();

    await expect
      .poll(async () => (await sidebar.boundingBox())?.width ?? 0)
      .toBeLessThanOrEqual(90);

    // Expandir Sidebar novamente
    await sidebar.getByRole('button', { name: /Expand Sidebar/i }).click();
    await expect(sidebar.getByRole('button', { name: /Collapse Sidebar/i })).toBeVisible();
    await expect(sidebar.getByText('AETHERFLOW')).toBeVisible();
    await expect(sidebar.getByText('Andriy M.')).toBeVisible();

    await expect
      .poll(async () => (await sidebar.boundingBox())?.width ?? 0)
      .toBeGreaterThanOrEqual(250);
  });

  test('04. CFD Studio workflow with FormulaBarXRay cell selection and formula evaluation', async ({
    page,
  }) => {
    await page.goto('/');
    await waitForBootRadialWipe(page);

    const sidebar = page.locator('aside[aria-label="Navegação Principal AETHERFLOW"]');
    await sidebar.getByRole('button', { name: /CFD Twin Studio/i }).click();

    await expect(
      page.getByRole('heading', { name: /CFD Thermal & Airflow Digital Twin Studio/i })
    ).toBeVisible();

    // Carregar preset L-Shape Plate para geometria clássica 2D
    await page.getByRole('button', { name: /L-Shape Plate/i }).click();
    await expect(page.getByText('F7 (R6, C5)')).toBeVisible();

    // Selecionar outra célula diretamente no grid interativo Canvas2D
    const canvas = page.getByRole('grid', { name: 'Grade Interativa 2D CFD Digital Twin' });
    await expect(canvas).toBeVisible();
    const box = await canvas.boundingBox();
    expect(box).not.toBeNull();

    // Clique em ~25% largura, ~25% altura (célula distinta de R6,C5)
    await page.mouse.click(box!.x + box!.width * 0.25, box!.y + box!.height * 0.25);

    // FormulaBarXRay deve refletir nova célula selecionada (D4 = R3, C3) e exibir coeficientes N/S/E/W
    await expect(page.getByText('F7 (R6, C5)')).toHaveCount(0);
    await expect(page.getByText('D4 (R3, C3)')).toBeVisible();
    await expect(page.getByText(/Pe_local =/)).toBeVisible();
    await expect(page.getByText(/a_P =/)).toBeVisible();

    // Testar avaliador reativo customizado da FormulaBarXRay
    const formulaInput = page.locator('input[placeholder*="Testar fórmula Excel"]');
    await formulaInput.fill('=(B2+D2)/2');
    await page.getByRole('button', { name: 'Eval', exact: true }).click();
    await expect(page.getByText(/Aplicado em D4 =/)).toBeVisible();

    // Avançar 1 iteração no solver
    await page.getByRole('button', { name: 'x1', exact: true }).click();
    await expect(page.getByText(/ITER #\d+|CONVERGED/)).toBeVisible();
  });

  test('05. Change Moderation individual approval and bulk safe approval gate', async ({
    page,
  }) => {
    await page.goto('/');
    await waitForBootRadialWipe(page);

    const sidebar = page.locator('aside[aria-label="Navegação Principal AETHERFLOW"]');
    const moderationNav = sidebar.getByRole('button', { name: /Change Moderation/i });
    await expect(moderationNav).toContainText('4');

    await moderationNav.click();
    await expect(
      page.getByRole('heading', { name: /Change Moderation & Thermal Canary Approval Gate/i })
    ).toBeVisible();

    // Aprovação individual do CR-4092
    const cr4092Card = page.locator('.aether-card', { hasText: 'CR-4092' });
    await expect(cr4092Card).toBeVisible();
    await cr4092Card.getByRole('button', { name: 'Approve', exact: true }).click();
    await expect(cr4092Card.getByText('APPROVED', { exact: true })).toBeVisible();
    await expect(moderationNav).toContainText('3');

    // Aprovação em lote apenas dos CRs seguros (Risk < 35: CR-4093 e CR-4094)
    await page.getByRole('button', { name: /Approve Safe Selected/i }).click();

    const cr4093Card = page.locator('.aether-card', { hasText: 'CR-4093' });
    const cr4094Card = page.locator('.aether-card', { hasText: 'CR-4094' });
    const cr4091Card = page.locator('.aether-card', { hasText: 'CR-4091' });

    await expect(cr4093Card.getByText('APPROVED', { exact: true })).toBeVisible();
    await expect(cr4094Card.getByText('APPROVED', { exact: true })).toBeVisible();

    // CR-4091 possui Risk Score 84 (>= 35) e Canary BLOCK_ROLLBACK, portanto deve permanecer PENDING
    await expect(cr4091Card.getByRole('button', { name: 'Approve', exact: true })).toBeVisible();
    await expect(moderationNav).toContainText('1');
  });
});
