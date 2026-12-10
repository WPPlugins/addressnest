<?php
/**
 * Remove plugin data on uninstall.
 *
 * @package AddressNest
 */

defined( 'WP_UNINSTALL_PLUGIN' ) || exit;

foreach ( array( 'f64aa_enabled', 'f64aa_api_key', 'f64aa_billing', 'f64aa_shipping', 'f64aa_restrict_countries', 'f64aa_installed_at' ) as $f64aa_option ) {
	delete_option( $f64aa_option );
}
delete_metadata( 'user', 0, 'f64aa_review_dismissed', '', true );
delete_metadata( 'user', 0, 'f64aa_review_snoozed_until', '', true );
