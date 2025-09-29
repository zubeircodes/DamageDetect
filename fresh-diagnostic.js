const puppeteer = require('puppeteer');

async function diagnosticSearch() {
  const args = process.argv.slice(2);
  
  if (args.length !== 5) {
    console.log('Usage: node fresh-diagnostic.js <make> <model> <year> <part> <zipcode>');
    console.log('Example: node fresh-diagnostic.js Honda Civic 2015 "front bumper" 37220');
    process.exit(1);
  }
  
  const [make, model, year, partName, zipCode] = args;
  
  console.log('\n🚀 Starting diagnostic with:');
  console.log(`  Make: ${make}`);
  console.log(`  Model: ${model}`);
  console.log(`  Year: ${year}`);
  console.log(`  Part: ${partName}`);
  console.log(`  Zip Code: ${zipCode}`);
  
  const browser = await puppeteer.launch({
    headless: false,
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
    protocolTimeout: 60000
  });
  
  const page = await browser.newPage();
  await page.setDefaultNavigationTimeout(60000);
  await page.setViewport({ width: 1366, height: 768 });
  
  const delay = (ms) => new Promise(resolve => setTimeout(resolve, ms));
  
  try {
    // STEP 1: Load homepage
    console.log('\n📄 STEP 1: Loading homepage...');
    await page.goto('https://www.car-part.com/', { 
      waitUntil: 'networkidle2',
      timeout: 30000 
    });
    await page.screenshot({ path: '1-homepage.png' });
    console.log('✓ Homepage loaded');
    await delay(2000);

    // STEP 2: Select year
    console.log('\n📅 STEP 2: Selecting year...');
    await page.select('select[name="userDate"]', year.toString());
    console.log(`✓ Year ${year} selected`);
    await delay(1500);
    
    // STEP 3: Select make/model
    console.log('\n🚗 STEP 3: Selecting make/model...');
    const modelOptions = await page.evaluate(() => {
      const select = document.querySelector('select[name="userModel"]');
      return Array.from(select.options).map(opt => ({
        value: opt.value,
        text: opt.text
      }));
    });
    
    const targetModel = `${make} ${model}`.toUpperCase();
    const matchingOption = modelOptions.find(opt => 
      opt.text.toUpperCase().includes(targetModel)
    );
    
    if (!matchingOption) {
      console.log('❌ Could not find model');
      await browser.close();
      return;
    }
    
    await page.select('select[name="userModel"]', matchingOption.value);
    console.log(`✓ Model selected: ${matchingOption.text}`);
    await delay(1500);
    
    // STEP 4: Select part
    console.log('\n🔧 STEP 4: Selecting part...');
    const partOptions = await page.evaluate(() => {
      const select = document.querySelector('select[name="userPart"]');
      return Array.from(select.options).map(opt => ({
        value: opt.value,
        text: opt.text
      }));
    });
    
    const matchingPart = partOptions.find(opt => 
      opt.text.toLowerCase().includes(partName.toLowerCase())
    );
    
    if (!matchingPart) {
      console.log('❌ Could not find part');
      await browser.close();
      return;
    }
    
    await page.select('select[name="userPart"]', matchingPart.value);
    console.log(`✓ Part selected: ${matchingPart.text}`);
    await delay(1000);
    
    // STEP 5: Enter zip code - THIS IS THE CRITICAL STEP
    console.log('\n📮 STEP 5: Entering zip code...');
    console.log(`  Attempting to enter: ${zipCode}`);
    
    // First, check if the field exists
    const zipFieldInfo = await page.evaluate(() => {
      const field = document.querySelector('input[name="userZip"]');
      if (!field) return { exists: false };
      
      return {
        exists: true,
        type: field.type,
        name: field.name,
        id: field.id,
        value: field.value,
        visible: field.offsetParent !== null
      };
    });
    
    console.log('  Zip field info:', zipFieldInfo);
    
    if (!zipFieldInfo.exists) {
      console.log('❌ ERROR: Zip code field does not exist!');
      await browser.close();
      return;
    }
    
    if (!zipFieldInfo.visible) {
      console.log('⚠️  WARNING: Zip code field exists but is not visible!');
    }
    
    // Clear and enter zip code
    console.log('  Clicking zip field...');
    await page.click('input[name="userZip"]');
    await delay(300);
    
    console.log('  Clearing field...');
    await page.evaluate(() => {
      document.querySelector('input[name="userZip"]').value = '';
    });
    
    console.log('  Typing zip code...');
    await page.type('input[name="userZip"]', zipCode, { delay: 50 });
    await delay(500);
    
    // Verify the zip code was entered
    const enteredZip = await page.evaluate(() => {
      return document.querySelector('input[name="userZip"]').value;
    });
    
    console.log(`  Verification: Field now contains "${enteredZip}"`);
    
    if (enteredZip === zipCode) {
      console.log('✅ SUCCESS: Zip code entered correctly!');
    } else {
      console.log(`❌ ERROR: Zip code mismatch! Expected "${zipCode}", got "${enteredZip}"`);
    }
    
    await page.screenshot({ path: '2-form-filled.png' });
    console.log('✓ Screenshot saved: 2-form-filled.png');
    
    // STEP 6: Submit form
    console.log('\n📤 STEP 6: Submitting form...');
    await page.evaluate(() => {
      const form = document.querySelector('form');
      if (form) form.submit();
    });
    console.log('✓ Form submitted');
    
    await delay(5000);
    
    // STEP 7: Analyze results
    console.log('\n📊 STEP 7: Analyzing results page...');
    
    const pageInfo = await page.evaluate(() => {
      return {
        url: window.location.href,
        title: document.title,
        bodyPreview: document.body.innerText.substring(0, 500),
        hasInvalidError: document.body.innerText.includes('INVALID SORT OPTION INPUT'),
        hasPostalCodeError: document.body.innerText.includes('postal code'),
        hasPrices: document.body.innerText.includes('$')
      };
    });
    
    console.log('Results:');
    console.log(`  URL: ${pageInfo.url}`);
    console.log(`  Title: ${pageInfo.title}`);
    console.log(`  Has "INVALID" error: ${pageInfo.hasInvalidError}`);
    console.log(`  Has postal code error: ${pageInfo.hasPostalCodeError}`);
    console.log(`  Has prices: ${pageInfo.hasPrices}`);
    
    console.log('\nPage content preview:');
    console.log(pageInfo.bodyPreview);
    
    await page.screenshot({ path: '3-results-page.png', fullPage: true });
    console.log('\n✓ Screenshot saved: 3-results-page.png');
    
    console.log('\n⏸️  Browser will stay open for 30 seconds...');
    await delay(30000);
    
  } catch (error) {
    console.error('\n❌ ERROR:', error.message);
    await page.screenshot({ path: 'error.png' });
  } finally {
    await browser.close();
    console.log('\n✓ Done!');
  }
}

diagnosticSearch();