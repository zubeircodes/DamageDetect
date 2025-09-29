const puppeteer = require('puppeteer');
const fs = require('fs');
const readline = require('readline');

class CarPartScraper {
  constructor() {
    this.browser = null;
    this.page = null;
  }

  async init() {
    this.browser = await puppeteer.launch({
      headless: true,
      args: ['--no-sandbox', '--disable-setuid-sandbox'],
      protocolTimeout: 60000  // Increase timeout to 60 seconds
    });
    this.page = await this.browser.newPage();
    await this.page.setDefaultNavigationTimeout(60000);
    await this.page.setDefaultTimeout(60000);
    
    // Set user agent to avoid detection
    await this.page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36');
    
    // Set viewport
    await this.page.setViewport({ width: 1366, height: 768 });
  }

  // Helper function to prompt user for input
  async promptUser(question) {
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout
    });

    return new Promise((resolve) => {
      rl.question(question, (answer) => {
        rl.close();
        resolve(answer);
      });
    });
  }

  // Helper function to wait
  async delay(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  async searchPart(make, model, year, partName, zipCode) {
    try {
      if (!zipCode) {
        throw new Error('Zip code is required. Please provide a valid zip code.');
      }

      console.log(`Searching for ${year} ${make} ${model} ${partName}...`);
      console.log(`Using zip code: ${zipCode}`);
      
      // Navigate to car-part.com
      await this.page.goto('https://www.car-part.com/', { 
        waitUntil: 'networkidle2',
        timeout: 30000 
      });

      console.log('Page loaded, filling out form...');
      await this.delay(2000);

      // Select year using the name attribute
      console.log('Selecting year...');
      await this.page.waitForSelector('select[name="userDate"]', { timeout: 10000 });
      await this.page.select('select[name="userDate"]', year.toString());
      await this.delay(1500);
      
      // The make/model are combined in one dropdown - need to find the right option
      console.log('Looking for make/model combination...');
      const modelOptions = await this.page.evaluate(() => {
        const select = document.querySelector('select[name="userModel"]');
        const options = Array.from(select.options).map(opt => ({
          value: opt.value,
          text: opt.text
        }));
        return options;
      });
      
      // Find the option that matches the make and model
      const targetModel = `${make} ${model}`.toUpperCase();
      const matchingOption = modelOptions.find(opt => 
        opt.text.toUpperCase().includes(targetModel) ||
        opt.text.toUpperCase().includes(`${make.toUpperCase()} ${model.toUpperCase()}`)
      );
      
      if (!matchingOption) {
        console.log('Available models:', modelOptions.slice(0, 20).map(o => o.text));
        throw new Error(`Could not find ${make} ${model} in the model dropdown. Please check the make/model spelling.`);
      }
      
      console.log(`Found matching model: ${matchingOption.text}`);
      await this.page.select('select[name="userModel"]', matchingOption.value);
      await this.delay(1500);
      
      // Select part from dropdown
      console.log('Looking for part...');
      const partOptions = await this.page.evaluate(() => {
        const select = document.querySelector('select[name="userPart"]');
        const options = Array.from(select.options).map(opt => ({
          value: opt.value,
          text: opt.text
        }));
        return options;
      });
      
      // Find matching part
      const matchingPart = partOptions.find(opt => 
        opt.text.toLowerCase().includes(partName.toLowerCase())
      );
      
      if (!matchingPart) {
        console.log('Available parts (first 30):', partOptions.slice(0, 30).map(o => o.text));
        throw new Error(`Could not find "${partName}" in the parts dropdown. Please check the part name.`);
      }
      
      console.log(`Found matching part: ${matchingPart.text}`);
      await this.page.select('select[name="userPart"]', matchingPart.value);
      await this.delay(1000);
      
      // Enter zip code (REQUIRED)
      console.log('Entering zip code...');
      
      // Click the field first
      await this.page.click('input[name="userZip"]');
      await this.delay(300);
      
      // Clear any existing value
      await this.page.evaluate(() => {
        const field = document.querySelector('input[name="userZip"]');
        if (field) field.value = '';
      });
      
      // Type the zip code
      await this.page.type('input[name="userZip"]', zipCode.toString(), { delay: 50 });
      await this.delay(500);
      
      // Verify it was entered
      const enteredZip = await this.page.evaluate(() => {
        return document.querySelector('input[name="userZip"]')?.value || '';
      });
      
      if (enteredZip !== zipCode.toString()) {
        throw new Error(`Zip code verification failed. Expected ${zipCode}, got ${enteredZip}`);
      }
      
      console.log(`✓ Zip code ${zipCode} entered successfully`);
      
      // Submit the form - try multiple methods
      console.log('Submitting form...');
      
      try {
        // Method 1: Try to submit the form directly
        await this.page.evaluate(() => {
          const form = document.querySelector('form');
          if (form) {
            form.submit();
          }
        });
        console.log('Form submitted via form.submit()');
      } catch (e) {
        console.log('Form submit failed, trying click method...');
        // Method 2: Try clicking with evaluate
        await this.page.evaluate(() => {
          const button = document.querySelector('input[type="image"]');
          if (button) {
            button.click();
          }
        });
      }
      
      // Wait for results to load with extended timeout
      console.log('Waiting for results...');
      try {
        await this.page.waitForNavigation({ 
          waitUntil: 'networkidle2', 
          timeout: 60000 
        });
      } catch (navError) {
        console.log('Navigation wait timed out, checking if page loaded anyway...');
        await this.delay(3000);
      }
      
      // Check if we need to select a trim level
      console.log('Checking for trim level selection...');
      const trimLevels = await this.page.evaluate(() => {
        // Look for radio buttons (common for trim selection)
        const radioButtons = Array.from(document.querySelectorAll('input[type="radio"]'));
        
        if (radioButtons.length > 0) {
          return radioButtons.map((radio, index) => {
            // Get the label text associated with this radio button
            let labelText = '';
            
            // Try to find label by 'for' attribute
            if (radio.id) {
              const label = document.querySelector(`label[for="${radio.id}"]`);
              if (label) labelText = label.textContent.trim();
            }
            
            // If no label found, look for parent label or nearby text
            if (!labelText) {
              const parentLabel = radio.closest('label');
              if (parentLabel) {
                labelText = parentLabel.textContent.trim();
              }
            }
            
            // If still no label, try next sibling text
            if (!labelText && radio.nextSibling) {
              labelText = radio.nextSibling.textContent?.trim() || '';
            }
            
            // If still nothing, try parent element text
            if (!labelText && radio.parentElement) {
              labelText = radio.parentElement.textContent.trim();
            }
            
            return {
              index: index,
              name: radio.name,
              value: radio.value,
              text: labelText,
              id: radio.id
            };
          });
        }
        
        // Fallback: look for links that might be trim levels
        const links = Array.from(document.querySelectorAll('a'));
        const trimLinks = links.filter(link => {
          const text = link.textContent.trim();
          return text.match(/^(Sdn|Cpe|Wgn|Van|Truck|SUV|Convertible),?\s+/i) ||
                 text.match(/(DX|LX|EX|SE|LE|XLE|Limited|Base|Sport|Touring)/i);
        });
        
        return trimLinks.map((link, index) => ({
          index: index,
          text: link.textContent.trim(),
          href: link.href,
          isLink: true
        }));
      });
      
      if (trimLevels.length > 0) {
        console.log('\n🚗 Multiple trim levels found. Please select one:');
        trimLevels.forEach((trim, index) => {
          console.log(`  ${index + 1}. ${trim.text}`);
        });
        console.log(`  ${trimLevels.length + 1}. Skip trim selection (may return no results)`);
        
        const answer = await this.promptUser('\nEnter the number of your choice: ');
        const choice = parseInt(answer.trim());
        
        if (choice > 0 && choice <= trimLevels.length) {
          const selectedTrim = trimLevels[choice - 1];
          console.log(`\nSelected: ${selectedTrim.text}`);
          
          // Check if it's a radio button or a link
          if (selectedTrim.isLink) {
            console.log('Navigating to trim-specific results...');
            await this.page.goto(selectedTrim.href, {
              waitUntil: 'networkidle2',
              timeout: 60000
            });
          } else {
            // It's a radio button - click it
            console.log('Selecting trim via radio button...');
            await this.page.evaluate((trimIndex) => {
              const radioButtons = document.querySelectorAll('input[type="radio"]');
              if (radioButtons[trimIndex]) {
                radioButtons[trimIndex].checked = true;
                radioButtons[trimIndex].click();
              }
            }, selectedTrim.index);
            
            await this.delay(1000);
            
            // Look for and click the submit button
            console.log('Submitting trim selection...');
            const submitted = await this.page.evaluate(() => {
              // Try to find a submit button
              const submitBtn = document.querySelector('input[type="submit"], button[type="submit"]');
              if (submitBtn) {
                submitBtn.click();
                return true;
              }
              
              // Try to submit the form
              const form = document.querySelector('form');
              if (form) {
                form.submit();
                return true;
              }
              
              return false;
            });
            
            if (submitted) {
              console.log('Waiting for results to load...');
              try {
                await this.page.waitForNavigation({ 
                  waitUntil: 'networkidle2', 
                  timeout: 60000 
                });
              } catch (e) {
                await this.delay(3000);
              }
            } else {
              console.log('Warning: Could not find submit button');
            }
          }
          
          await this.delay(2000);
        } else if (choice === trimLevels.length + 1) {
          console.log('Skipping trim selection...');
        } else {
          console.log('Invalid selection. Proceeding without trim selection...');
        }
      }
      
      // Extract pricing data
      const results = await this.extractPricingData();
      
      if (results.length === 0) {
        console.log('No results found for this search.');
        return {
          make,
          model,
          year,
          partName,
          zipCode,
          results: [],
          averagePrice: 0,
          priceRange: { min: 0, max: 0 },
          totalResults: 0
        };
      }
      
      // Calculate statistics
      const prices = results.map(r => r.price).filter(p => p > 0);
      const averagePrice = prices.length > 0 ? prices.reduce((a, b) => a + b, 0) / prices.length : 0;
      const minPrice = prices.length > 0 ? Math.min(...prices) : 0;
      const maxPrice = prices.length > 0 ? Math.max(...prices) : 0;
      
      return {
        make,
        model,
        year,
        partName,
        zipCode,
        results,
        averagePrice: Math.round(averagePrice * 100) / 100,
        priceRange: { min: minPrice, max: maxPrice },
        totalResults: results.length
      };
      
    } catch (error) {
      console.error('Error searching for part:', error.message);
      return {
        make,
        model,
        year,
        partName,
        zipCode: zipCode || '',
        results: [],
        averagePrice: 0,
        priceRange: { min: 0, max: 0 },
        totalResults: 0,
        error: error.message
      };
    }
  }

  async extractPricingData() {
    try {
      // Wait for results table to load
      await this.page.waitForSelector('table', { timeout: 10000 });
      
      const results = await this.page.evaluate(() => {
        const rows = document.querySelectorAll('table tr');
        const data = [];
        
        for (let i = 1; i < rows.length; i++) { // Skip header row
          const row = rows[i];
          const cells = row.querySelectorAll('td');
          
          if (cells.length >= 3) {
            const allText = row.textContent;
            
            // Try to extract price - look for dollar amounts
            const priceMatch = allText.match(/\$\s*([\d,]+\.?\d*)/);
            const price = priceMatch ? parseFloat(priceMatch[1].replace(/,/g, '')) : 0;
            
            if (price > 0) {
              // Extract other details
              const cellTexts = Array.from(cells).map(c => c.textContent.trim());
              
              data.push({
                description: cellTexts[0] || '',
                price: price,
                location: cellTexts[2] || '',
                phone: cellTexts[3] || '',
                allDetails: cellTexts.join(' | ')
              });
            }
          }
        }
        
        return data;
      });
      
      return results;
      
    } catch (error) {
      console.error('Error extracting pricing data:', error.message);
      return [];
    }
  }

  async close() {
    if (this.browser) {
      await this.browser.close();
    }
  }
}

// Usage function
async function searchCarPart(make, model, year, partName, zipCode) {
  const scraper = new CarPartScraper();
  
  try {
    await scraper.init();
    const result = await scraper.searchPart(make, model, year, partName, zipCode);
    
    console.log('\n--- SEARCH RESULTS ---');
    console.log(`Vehicle: ${year} ${make} ${model}`);
    console.log(`Part: ${partName}`);
    console.log(`Zip Code: ${zipCode}`);
    console.log(`Total Results: ${result.totalResults}`);
    
    if (result.totalResults > 0) {
      console.log(`Average Price: $${result.averagePrice}`);
      console.log(`Price Range: $${result.priceRange.min} - $${result.priceRange.max}`);
      
      console.log('\n--- INDIVIDUAL RESULTS ---');
      result.results.forEach((item, index) => {
        console.log(`${index + 1}. ${item.description}`);
        console.log(`   Price: $${item.price}`);
        console.log(`   Location: ${item.location}`);
        console.log(`   Phone: ${item.phone}`);
        console.log('');
      });
    } else {
      console.log('No results found.');
      if (result.error) {
        console.log(`Error: ${result.error}`);
      }
    }
    
    return result;
    
  } catch (error) {
    console.error('Script error:', error);
    return null;
  } finally {
    await scraper.close();
  }
}

// Export for use as module
module.exports = { CarPartScraper, searchCarPart };

// Command line usage
if (require.main === module) {
  const args = process.argv.slice(2);
  
  if (args.length !== 5) {
    console.log('Usage: node carScript.js <make> <model> <year> <part> <zipcode>');
    console.log('Example: node carScript.js Honda Civic 2015 "bumper" 37220');
    console.log('\nNote: Zip code is REQUIRED for car-part.com to return results');
    console.log('Part name should match options in the dropdown (e.g., "bumper" not "front bumper")');
    process.exit(1);
  }
  
  const [make, model, year, partName, zipCode] = args;
  
  searchCarPart(make, model, year, partName, zipCode)
    .then(() => {
      console.log('Search completed.');
      process.exit(0);
    })
    .catch(error => {
      console.error('Error:', error);
      process.exit(1);
    });
}

// Additional utility functions
function saveResultsToFile(results, filename) {
  const data = JSON.stringify(results, null, 2);
  fs.writeFileSync(filename, data);
  console.log(`Results saved to ${filename}`);
}

function loadResultsFromFile(filename) {
  try {
    const data = fs.readFileSync(filename, 'utf8');
    return JSON.parse(data);
  } catch (error) {
    console.error('Error loading results:', error.message);
    return null;
  }
}

// Batch search function
async function batchSearch(searches) {
  const scraper = new CarPartScraper();
  await scraper.init();
  
  const results = [];
  
  for (const search of searches) {
    const { make, model, year, partName, zipCode } = search;
    const result = await scraper.searchPart(make, model, year, partName, zipCode);
    results.push(result);
    
    // Add delay between searches to be respectful
    await new Promise(resolve => setTimeout(resolve, 2000));
  }
  
  await scraper.close();
  return results;
}

// Example batch search
const exampleBatchSearches = [
  { make: 'Honda', model: 'Civic', year: 2015, partName: 'front bumper', zipCode: '37220' },
  { make: 'Honda', model: 'Civic', year: 2015, partName: 'headlight', zipCode: '37220' },
  { make: 'Toyota', model: 'Camry', year: 2018, partName: 'door', zipCode: '37220' }
];

// Uncomment to run batch search
// batchSearch(exampleBatchSearches).then(results => {
//   console.log('Batch search completed');
//   saveResultsToFile(results, 'batch_results.json');
// });