exports.openArea = async function openArea(page,route) {
  const link = page.locator('nav a[href="#' + route + '"]');
  if (!await link.isVisible()) await page.getByRole('button',{name:'Menu',exact:true}).click();
  await link.click();
};
