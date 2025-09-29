const puppeteer = require('puppeteer');

async function debugCarPartSite() {
  const browser = await puppeteer.launch({
    headless: false,  // Show the browser
    args: ['--no-sandbox', '--disable-setuid-sandbox']
  });
  
  const page = await browser.newPage();
  await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36');
  await page.setViewport({ width: 1366, height: 768 });
  
  console.log('Navigating to car-part.com...');
  await page.goto('https://www.car-part.com/', { 
    waitUntil: 'networkidle2',
    timeout: 30000 
  });
  
  console.log('Page loaded. Taking screenshot...');
  await page.screenshot({ path: 'carpart-homepage.png' });
  console.log('Screenshot saved to carpart-homepage.png');
  
  // Get all form elements on the page
  const formInfo = await page.evaluate(() => {
    const info = {
      title: document.title,
      url: window.location.href,
      forms: [],
      allInputs: [],
      allSelects: []
    };
    
    // Get all forms
    document.querySelectorAll('form').forEach((form, index) => {
      info.forms.push({
        index,
        id: form.id,
        action: form.action,
        method: form.method,
        elementCount: form.elements.length
      });
    });
    
    // Get all input fields
    document.querySelectorAll('input').forEach(input => {
      info.allInputs.push({
        type: input.type,
        name: input.name,
        id: input.id,
        placeholder: input.placeholder,
        value: input.value
      });
    });
    
    // Get all select fields
    document.querySelectorAll('select').forEach(select => {
      const options = Array.from(select.options).slice(0, 5).map(opt => opt.value);
      info.allSelects.push({
        name: select.name,
        id: select.id,
        optionCount: select.options.length,
        firstFewOptions: options
      });
    });
    
    return info;
  });
  
  console.log('\n=== PAGE INFORMATION ===');
  console.log('Title:', formInfo.title);
  console.log('URL:', formInfo.url);
  
  console.log('\n=== FORMS FOUND ===');
  formInfo.forms.forEach(form => {
    console.log(`Form ${form.index}:`, form);
  });
  
  console.log('\n=== SELECT DROPDOWNS ===');
  formInfo.allSelects.forEach(select => {
    console.log('Select:', select);
  });
  
  console.log('\n=== INPUT FIELDS ===');
  formInfo.allInputs.forEach(input => {
    console.log('Input:', input);
  });
  
  console.log('\n\nBrowser will stay open for 30 seconds so you can inspect it...');
  await new Promise(resolve => setTimeout(resolve, 30000));
  
  await browser.close();
  console.log('Done!');
}

debugCarPartSite().catch(console.error);