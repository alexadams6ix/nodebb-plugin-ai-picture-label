'use strict';

define('admin/plugins/ai-picture-label', ['settings'], function (settings) {
	return {
		init: function () {
			const form = $('.ai-picture-label-settings');
			settings.load('ai-picture-label', form);
			$('#save').on('click', function () {
				settings.save('ai-picture-label', form);
			});
		},
	};
});
