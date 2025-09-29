const puppeteer = require('puppeteer');

async function diagnosticSearch(make, model, year, partName, zipCode) {
  if (!zipCode) {
    console.log('❌ ERROR: Zip code is required!');
    console.log('Usage: node diagnostic.js <make> <model> <year> <part> <zipcode>');
    process.exit(1);
  }
  
  const browser = await puppeteer.launch({
    headless: false,  // Show browser so we can see what's happening
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
    protocolTimeout: 60000
  });
  
  const page = await browser.newPage();
  await page.setDefaultNavigationTimeout(60000);
  await page.setDefaultTimeout(60000);
  await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36');
  await page.setViewport({ width: 1366, height: 768 });
  
  const delay = (ms) => new Promise(resolve => setTimeout(resolve, ms));
  
  try {
    console.log(`\n=== STEP 1: Loading homepage ===`);
    await page.goto('https://www.car-part.com/', { 
      waitUntil: 'networkidle2',
      timeout: 30000 
    });
    await page.screenshot({ path: '1-homepage.png' });
    console.log('Screenshot saved: 1-homepage.png');
    await delay(2000);

    console.log(`\n=== STEP 2: Selecting year: ${year} ===`);
    await page.select('select[name="userDate"]', year.toString());
    await delay(1500);
    
    console.log(`\n=== STEP 3: Finding and selecting model: ${make} ${model} ===`);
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
    
    console.log(`✓ Found: ${matchingOption.text}`);
    await page.select('select[name="userModel"]', matchingOption.value);
    await delay(1500);
    
    console.log(`\n=== STEP 4: Finding and selecting part: ${partName} ===`);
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
      console.log('Available parts:', partOptions.slice(0, 20).map(o => o.text));
      await browser.close();
      return;
    }
    
    console.log(`✓ Found: ${matchingPart.text}`);
    await page.select('select[name="userPart"]', matchingPart.value);
    await delay(1000);
    
    await page.screenshot({ path: '2-form-filled.png' });
    console.log('Screenshot saved: 2-form-filled.png');
    
    console.log(`\n=== STEP 6: Submitting form ===`);
    await page.evaluate(() => {
      const form = document.querySelector('form');
      if (form) form.submit();
    });
    
    await delay(5000);  // Wait for page to load
    
    console.log(`\n=== STEP 7: Analyzing results page ===`);
    const pageInfo = await page.evaluate(() => {
      return {
        url: window.location.href,
        title: document.title,
        bodyText: document.body.innerText.substring(0, 500),
        tableCount: document.querySelectorAll('table').length,
        tables: Array.from(document.querySelectorAll('table')).map((table, i) => ({
          index: i,
          rows: table.querySelectorAll('tr').length,
          cells: table.querySelectorAll('td').length,
          hasPrice: table.innerText.includes('$'),
          preview: table.innerText.substring(0, 200)
        })),
        hasPrices: document.body.innerText.includes('$'),
        hasNoResults: document.body.innerText.toLowerCase().includes('no results') ||
                     document.body.innerText.toLowerCase().includes('no parts found') ||
                     document.body.innerText.toLowerCase().includes('0 results')
      };
    });
    
    console.log('\n📊 Results Page Info:');
    console.log('URL:', pageInfo.url);
    console.log('Title:', pageInfo.title);
    console.log('Has prices ($):', pageInfo.hasPrices);
    console.log('Has "no results" message:', pageInfo.hasNoResults);
    console.log('Number of tables:', pageInfo.tableCount);
    
    console.log('\n📋 Tables found:');
    pageInfo.tables.forEach(table => {
      console.log(`\nTable ${table.index}:`);
      console.log(`  Rows: ${table.rows}, Cells: ${table.cells}`);
      console.log(`  Has prices: ${table.hasPrice}`);
      console.log(`  Preview: ${table.preview}`);
    });
    
    console.log('\n📄 Page body preview:');
    console.log(pageInfo.bodyText);
    
    await page.screenshot({ path: '3-results-page.png', fullPage: true });
    console.log('\nScreenshot saved: 3-results-page.png (full page)');
    
    // Try to extract any data we can find
    console.log(`\n=== STEP 8: Attempting to extract data ===`);
    const extractedData = await page.evaluate(() => {
      const allText = document.body.innerText;
      const priceMatches = allText.match(/\$[\d,]+\.?\d*/g) || [];
      
      // Look for any table with data
      const tables = document.querySelectorAll('table');
      const tableData = [];
      
      tables.forEach((table, i) => {
        const rows = table.querySelectorAll('tr');
        rows.forEach((row, j) => {
          const cells = Array.from(row.querySelectorAll('td, th')).map(c => c.innerText.trim());
          if (cells.length > 0) {
            tableData.push({
              table: i,
              row: j,
              cells: cells
            });
          }
        });
      });
      
      return {
        pricesFound: priceMatches,
        tableData: tableData.slice(0, 10)  // First 10 rows
      };
    });
    
    console.log('\n💰 Prices found on page:', extractedData.pricesFound);
    console.log('\n📊 Table data (first 10 rows):');
    extractedData.tableData.forEach(row => {
      console.log(`Table ${row.table}, Row ${row.row}:`, row.cells);
    });
    
    console.log('\n\n⏸️  Browser will stay open for 30 seconds for manual inspection...');
    await delay(30000);
    
  } catch (error) {
    console.error('❌ Error:', error.message);
    await page.screenshot({ path: 'error-page.png' });
  } finally {
    await browser.close();
    console.log('\n✓ Done! Check the screenshots and console output above.');
  }
}

// Run the diagnostic
const args = process.argv.slice(2);
if (args.length !== 5) {
  console.log('Usage: node diagnostic.js <make> <model> <year> <part> <zipcode>');
  console.log('Example: node diagnostic.js Honda Civic 2015 "front bumper" 37220');
  process.exit(1);
}

const [make, model, year, partName, zipCode] = args;
diagnosticSearch(make, model, year, partName, zipCode);