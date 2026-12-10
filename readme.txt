=== AddressNest – Checkout Address Autocomplete with Google Maps ===
Contributors: zeejay90
Tags: address autocomplete, checkout address, checkout block, google places, address
Requires at least: 6.5
Tested up to: 7.2
Requires PHP: 7.4
Stable tag: 1.0.0
License: GPLv2 or later
License URI: https://www.gnu.org/licenses/gpl-2.0.html

Address autocomplete for WooCommerce block and classic checkout, using Google Maps. Pick an address and the fields fill in.

== Description ==

Typing a full address on a phone is slow, and typos mean failed deliveries. AddressNest adds **address autocomplete** to WooCommerce checkout, using Google Maps: customers start typing their street, pick their address from the suggestions, and the street, city, state, postcode and country fill in for them.

It works with the **WooCommerce Checkout block**, the default checkout in new stores, and with the classic `[woocommerce_checkout]` shortcode checkout. It uses Google's current **Places API (New)**.

= Features =

* Address suggestions on the billing and shipping street address fields
* Fills street, apartment or unit, city, state or county, postcode and country
* Works on the Checkout block and the classic checkout
* Can limit suggestions to the countries you sell and ship to, when that is 15 countries or fewer (Google's limit). Stores that sell to more countries get suggestions from every country.
* Matches Google's regions to WooCommerce's state and county lists
* Writes the street correctly for the country, for example "Hauptstraße 5" in Germany and "5 Main Street" in the US
* Full keyboard support: arrow keys, Enter and Escape
* Tells the customer when they pick an address in a country you don't sell to
* Google is only loaded when a customer starts typing an address, so it does not slow down your checkout page
* Suggestions appear in your site's language

= What you need =

A Google Maps Platform API key with the **Maps JavaScript API** and **Places API (New)** turned on. Google includes a free monthly allowance, and most small stores stay inside it. See Google's pricing page for the current limits.

= Setup =

1. Install and activate the plugin.
2. Go to **WooCommerce > Settings > Address Autocomplete**.
3. Paste your Google Maps API key and save.

That's it. Open your checkout and start typing an address.

== External services ==

This plugin connects to the **Google Maps Platform** (Maps JavaScript API and Places API (New)), provided by Google LLC, to suggest addresses at checkout.

* **When:** only on the checkout page, and only after a customer types at least 3 characters into a street address field that has autocomplete turned on.
* **What is sent:** the text the customer types into the street address field, the site's language, the countries the store sells to, a random session token, the store's Google API key, and the visitor's IP address and browser details, as with any request to Google. When the customer picks a suggestion, its place ID is sent to get the full address.
* **Why:** to show address suggestions and fill in the address fields.

Google's terms: https://cloud.google.com/maps-platform/terms
Google's privacy policy: https://policies.google.com/privacy

Nothing is sent to Fusion64.

== Installation ==

1. Upload the plugin through **Plugins > Add New**, or search for "AddressNest".
2. Activate it. WooCommerce must be active.
3. Go to **WooCommerce > Settings > Address Autocomplete** and add your Google Maps API key.

== Frequently Asked Questions ==

= How do I get a Google Maps API key? =

Open the Google Cloud console, create a project and turn on billing. Enable the **Maps JavaScript API** and **Places API (New)**, then go to Credentials and create an API key. For safety, restrict the key to your website address (for example `https://yourstore.com/*`) and to those two APIs.

= Does it work with the WooCommerce Checkout block? =

Yes. It works on the Checkout block and on the classic shortcode checkout.

= Does it cost anything? =

The plugin is free. Google charges for address suggestions above its free monthly allowance. Check Google's Maps Platform pricing page for the current limits. You can set a budget alert or a daily quota in the Google Cloud console.

= Can I limit suggestions to my country? =

Yes. With "Only suggest addresses in the countries you sell and ship to" turned on, suggestions come from your selling and shipping countries in **WooCommerce > Settings > General**. Google allows up to 15 countries; if you sell to more, suggestions come from every country.

= Suggestions don't appear. What should I check? =

Open your browser's console on the checkout page and look for a message starting with "[AddressNest]". The most common causes are: Places API (New) is not enabled, billing is not turned on for the Google Cloud project, or the key's website restriction doesn't include your domain.

= Does it show suggestions in My Account? =

Not in this version. Address suggestions work at checkout.

= For developers =

PHP filters: `f64aa_load` (load on other pages), `f64aa_regions`, `f64aa_primary_types`, `f64aa_script_config` (add inputs with `extraFields`, request more place fields with `placeFields`), `f64aa_settings` (add settings fields). Action: `f64aa_loaded`.

JavaScript events on `document`: `f64aa:request` (change the Google request), `f64aa:address` (change the address before it is filled, or call `preventDefault()` to fill it yourself) and `f64aa:filled`.

== Screenshots ==

1. Address suggestions on the WooCommerce Checkout block.
2. The address filled in after picking a suggestion.
3. Settings at WooCommerce > Settings > Address Autocomplete.

== Changelog ==

= 1.0.0 =
* First release: Google Places (New) address autocomplete for the Checkout block and classic checkout.
