exports.openArea = async function openArea(page,route) {
  const link = page.locator('.tab-bar a[href="#' + route + '"],#module-menu a[href="#' + route + '"]');
  if (!await link.isVisible()) await page.getByRole('button',{name:'Menu',exact:true}).click();
  await link.click();
};

exports.accountAction = async function accountAction(page,name) {
  const action = page.getByRole('button',{name,exact:true});
  if (!await action.isVisible()) await page.locator('#session-settings > summary').click();
  await action.click();
};
